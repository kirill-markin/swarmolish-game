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
  async function submit(url, headers, body) {
    const request = new Request(url, { method: 'POST', headers, body: JSON.stringify(body) })
    const response = await archive.fetch(request, env, { waitUntil: task => tasks.push(task) })
    await Promise.all(tasks)
    return response
  }
  const post = async (url, headers, body) => (await submit(url, headers, body)).status
  return { db, env, outbox, post, submit }
}

test('voluntary feedback stays separate from analytics and only notifies the owner with a dashboard link', async t => {
  const { db, env, outbox, post } = inbox(t)
  db.exec('UPDATE analytics_control SET enabled = 0')
  assert.equal(await post(endpoint, headers, report), 204)
  const { id, created_at, notified_at, ...stored } = db.prepare('SELECT * FROM feedback').get()
  assert.deepEqual(stored, { ...report, status: 'open' })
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

test('itch feedback accepts screenshots without a reply address or analytics consent', async t => {
  const { db, env, outbox, submit } = inbox(t)
  db.exec('UPDATE analytics_control SET enabled = 0')
  const { email, ...message } = report
  for (const origin of ['https://html.itch.zone', 'https://html-classic.itch.zone']) {
    const preflight = await archive.fetch(new Request(endpoint, { method: 'OPTIONS', headers: { origin } }), env)
    assert.equal(preflight.status, 204)
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin)
    assert.equal(preflight.headers.get('Access-Control-Allow-Methods'), 'POST')
    assert.equal(preflight.headers.get('Access-Control-Allow-Headers'), 'Content-Type')
    const rejected = await submit(endpoint, { ...headers, origin }, report)
    assert.equal(rejected.status, 400)
    assert.equal(rejected.headers.get('Access-Control-Allow-Origin'), origin)
    const accepted = await submit(endpoint, { ...headers, origin }, message)
    assert.equal(accepted.status, 204)
    assert.equal(accepted.headers.get('Access-Control-Allow-Origin'), origin)
  }
  assert.equal(outbox.length, 2)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM feedback WHERE email = '' AND screenshot = ?").get(report.screenshot).n, 2)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 0)
})

test('feedback blocks unapproved origins, malformed submissions and excess volume before notifying', async t => {
  const { db, env, post, outbox } = inbox(t)
  assert.equal((await archive.fetch(new Request(endpoint), env)).status, 405)
  assert.equal(await post('https://preview.workers.dev/feedback', headers, report), 403)
  for (const origin of ['null', 'https://html.itch.zone.example.com', 'https://itch.io']) {
    const denied = await archive.fetch(new Request(endpoint, { method: 'OPTIONS', headers: { origin } }), env)
    assert.equal(denied.status, 403)
    assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null)
    assert.equal(await post(endpoint, { ...headers, origin }, report), 403)
  }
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
  const insert = db.prepare(`INSERT INTO feedback (id, created_at, category, message, email, screenshot, build, device)
    VALUES (?, ?, 'bug', 'test', '', '', 'source', 'desktop')`)
  for (let i = 0; i < 90; i++) insert.run(String(i), Date.now())
  assert.equal(await post(endpoint, headers, report), 429)
  assert.equal(outbox.length, 0)
})
