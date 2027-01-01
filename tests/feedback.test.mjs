import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { website } from '../src/platforms.ts'
import archive from '../worker/archive.ts'
import { retryFeedback } from '../worker/feedback.ts'
import { database } from './analytics-database.mjs'

const report = {
  category: 'bug', message: 'A battle froze.', email: 'player@example.org',
  screenshot: createCanvas(48, 36).toDataURL('image/jpeg'), build: 'a123456789be', device: 'tablet',
}
const headers = { origin: website, 'CF-Connecting-IP': '192.0.2.1', 'Content-Type': 'application/json', 'Sec-GPC': '1' }
const endpoint = website + '/feedback'

function inbox(t) {
  const db = database(t)
  const outbox = []
  const tasks = []
  const env = {
    FEEDBACK_LIMIT: { limit: () => ({ success: true }) },
    FEEDBACK_EMAIL: { send: mail => { outbox.push(mail) } },
    ANALYTICS: { prepare(sql) {
      const statement = db.prepare(sql)
      return { bind: (...params) => ({
        run: () => ({ meta: statement.run(...params) }),
        first: key => statement.get(...params)?.[key] ?? null,
      }) }
    } },
  }
  async function post(url, headers, body) {
    const request = new Request(url, { method: 'POST', headers, body: JSON.stringify(body) })
    const response = await archive.fetch(request, env, { waitUntil: task => tasks.push(task) })
    await Promise.all(tasks)
    return response.status
  }
  return { db, env, outbox, post }
}

test('voluntary feedback stays separate from analytics and only notifies the owner with a dashboard link', async t => {
  const { db, env, outbox, post } = inbox(t)
  db.exec('UPDATE analytics_control SET enabled = 0')
  assert.equal(await post(endpoint, headers, report), 204)
  const { id, created_at, notified_at, ...stored } = db.prepare('SELECT * FROM feedback').get()
  assert.deepEqual(stored, report)
  assert.ok(id && notified_at >= created_at)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 0)
  assert.equal(outbox.length, 1)
  assert.equal(outbox[0].to, 'kirill@kirill-markin.com')
  assert.ok(outbox[0].text.includes('https://analytics.swarmolish.com/#feedback'))
  for (const value of [report.message, report.email, report.screenshot]) assert.ok(!JSON.stringify(outbox).includes(value))

  const mail = env.FEEDBACK_EMAIL
  env.FEEDBACK_EMAIL = { send: async () => { throw new Error('Mail service unavailable') } }
  assert.equal(await post(endpoint, headers, { ...report, email: '', screenshot: '' }), 204)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM feedback WHERE notified_at IS NULL').get().n, 1)
  env.FEEDBACK_EMAIL = mail
  db.exec('UPDATE feedback SET created_at = 0')
  await retryFeedback(env)
  await retryFeedback(env)
  assert.equal(outbox.length, 2)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM feedback WHERE notified_at IS NULL').get().n, 0)
})

test('feedback blocks portal requests, malformed submissions and excess volume before notifying', async t => {
  const { db, env, post, outbox } = inbox(t)
  assert.equal((await archive.fetch(new Request(endpoint), env)).status, 405)
  assert.equal(await post('https://preview.workers.dev/feedback', headers, report), 403)
  assert.equal(await post(endpoint, { ...headers, origin: 'https://html.itch.zone' }, report), 403)
  assert.equal(await post(endpoint, { ...headers, 'Content-Type': 'text/plain' }, report), 415)
  assert.equal(await post(endpoint, headers, { ...report, message: 'a'.repeat(415_000) }), 413)
  for (const change of [
    { category: 'spam' }, { message: ' ' }, { email: 'a@b\nc@d' }, { message: 'a'.repeat(2001) },
    { screenshot: 'data:image/jpeg;base64,AAAA' }, { screenshot: createCanvas(1281, 1).toDataURL('image/jpeg') },
  ]) assert.equal(await post(endpoint, headers, { ...report, ...change }), 400)
  const limit = env.FEEDBACK_LIMIT
  env.FEEDBACK_LIMIT = { limit: () => ({ success: false }) }
  assert.equal(await post(endpoint, headers, report), 429)
  env.FEEDBACK_LIMIT = limit
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM feedback').get().n, 0)
  const insert = db.prepare("INSERT INTO feedback VALUES (?, ?, 'bug', 'test', '', '', 'source', 'desktop', NULL)")
  for (let i = 0; i < 90; i++) insert.run(String(i), Date.now())
  assert.equal(await post(endpoint, headers, report), 429)
  assert.equal(outbox.length, 0)
})
