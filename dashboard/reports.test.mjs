import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { database } from '../tests/analytics-database.mjs'
import { overviewQuery } from './query.ts'
import { classify, editRequest, filterIssues, issueKey, latestDecisions, saveDecision } from './issues.ts'
import { detail, errorReport, group, feedback } from './reports.ts'
import { review } from './feedback.ts'
import { setFeedbackStatus } from '../worker/feedback-status.ts'

const now = Date.parse('2026-03-10T12:00Z')
function rows(db, name, filters, ...params) {
  const raw = readFileSync(new URL(name + '.sql', import.meta.url), 'utf8')
  const query = overviewQuery(raw, new URLSearchParams(filters), now)
  return db.prepare(query.sql).all(...query.params, ...params)
}

test('errors group by location and isolate the latest example with preceding actions, including late Debug', t => {
  const db = database(t)
  const insert = db.prepare(`INSERT INTO events
    (event_id, occurred_at, received_at, schema_version, player_id, session_id, campaign_id,
     platform, game_version, device, source, event_type, properties, event_seq)
    VALUES (?, ?, ?, ?, ?, ?, 'campaign', 'website', 'abc123456789', 'desktop', 'demo', ?, ?, ?)`)
  const frame = { file: 'ground.worker-aBCdef12.js', line: 42, column: 7 }
  const crash = { kind: 'runtime', stage: 'play', exception: 'TypeError', frames: [frame],
    browser: 'Firefox', os: 'Linux', lastAction: 'draw' }
  function send(player, session, seq, type, data) {
    const id = crypto.randomUUID()
    insert.run(id, now - 100 + seq, now, data.frames ? 11 : 10, player, session, type, JSON.stringify(data), seq)
    return id
  }
  send('a', 's1', 1, 'game_error', crash)
  send('a', 's2', 2, 'game_error', crash)
  send('b', 's3', 1, 'army_drawn', {})
  send('b', 's3', 2, 'session_activity', {})
  send('b', 's3', 3, 'wizard_order', {})
  const latest = send('b', 's3', 4, 'game_error', crash)
  send('b', 's3', 5, 'game_error', { ...crash, frames: [{ ...frame, column: 8 }] })
  send('b', 's3', 6, 'lesson_completed', {})
  const debug = send('c', 's4', 7, 'game_error', crash)
  send('c', 's4', 8, 'debug_opened', {})
  send('d', 's5', 9, 'game_error', { kind: 'runtime' })
  const groups = rows(db, 'errors', '', 25, 0, '').map(group)
  assert.equal(groups.length, 3)
  assert.equal(groups[0].id, latest)
  assert.equal(rows(db, 'errors', '', 1, 0, debug).length, 0)
  assert.equal(rows(db, 'errors', '', 1, 0, latest)[0].id, latest)
  assert.deepEqual(groups.map(g => [g.players, g.sessions, g.occurrences, g.col]),
    [[2, 3, 3, 7], [1, 1, 1, null], [1, 1, 1, 8]])
  assert.equal(rows(db, 'errors', 'audience=qa', 25, 0, '')[0].id, debug)
  assert.equal(rows(db, 'error-detail', '', debug).length, 0)
  assert.equal(rows(db, 'error-detail', 'audience=qa', debug).length, 1)
  const [row] = rows(db, 'error-detail', '', latest)
  const example = detail({ ...row, actions: JSON.parse(row.actions), frames: JSON.parse(row.frames) })
  assert.deepEqual(example.frames, [frame])
  assert.deepEqual(example.actions, ['wizard_order', 'army_drawn'])
  assert.equal('player_id' in row || 'session_id' in row, false)

  send('a', 's6', 1, 'graphics_startup', { code: 'webgl2', outcome: 'failed' })
  send('a', 's6', 2, 'graphics_startup', { code: 'webgl2', outcome: 'recovered' })
  send('c', 's4', 9, 'graphics_startup', { code: 'canvas2d', outcome: 'failed' })
  const summary = rows(db, 'graphics', '')
  assert.deepEqual({ ...summary[0] }, { code: 'webgl2', failed: 1, retry_failed: 0, recovered: 1 })
  assert.equal(summary.length, 1)
})

test('feedback pages filter by review status before pagination and exclude screenshots', async t => {
  const db = database(t)
  const insert = db.prepare(`INSERT INTO feedback (id, created_at, category, message, email, screenshot, build, device)
    VALUES (?, ?, 'bug', ?, '', ?, '0123456789ab', 'mobile')`)
  insert.run(crypto.randomUUID(), now, '<markup>', 'image')
  insert.run(crypto.randomUUID(), now - 10, 'older', '')
  insert.run(crypto.randomUUID(), now - 10 * 86_400_000, 'outside', '')
  const [first] = rows(db, 'feedback', '', 'open', 1, 0)
  assert.equal('screenshot' in first, false)
  assert.equal(feedback(first).attached, 1)
  assert.equal(feedback(first).message, '<markup>')
  const older = rows(db, 'feedback', '', 'open', 25, 1).map(feedback)
  assert.equal(older.length, 1)
  assert.equal(older[0].attached, 0)

  const d1 = { prepare: sql => ({ bind: (...params) => ({ run: () => ({ meta: db.prepare(sql).run(...params) }) }) }) }
  const service = { setStatus: (id, status) => setFeedbackStatus(d1, id, status) }
  const origin = 'https://analytics.swarmolish.com'
  const headers = { origin, 'Content-Type': 'application/json' }
  function change(id, status, headers) {
    return review(new Request(origin + '/api/feedback-status', {
      method: 'POST', headers, body: JSON.stringify({ id, status }),
    }), service)
  }
  await assert.rejects(change(first.id, 'reviewed', { origin }), RangeError)
  await assert.rejects(change(first.id, 'reviewed', { ...headers, origin: 'https://example.org' }), RangeError)
  await assert.rejects(change(first.id, 'unknown', headers), RangeError)
  await assert.rejects(change('bad-id', 'reviewed', headers), RangeError)
  assert.equal((await change(crypto.randomUUID(), 'reviewed', headers)).status, 404)
  assert.deepEqual(rows(db, 'feedback', '', 'open', 1, 0), [first])
  assert.deepEqual(await (await change(first.id, 'reviewed', headers)).json(), { id: first.id, status: 'reviewed' })
  assert.deepEqual(rows(db, 'feedback', '', 'open', 1, 0).map(feedback), older)
  assert.deepEqual(rows(db, 'feedback', '', 'reviewed', 25, 0).map(feedback), [{ ...feedback(first), status: 'reviewed' }])
  assert.equal((await change(first.id, 'open', headers)).status, 200)
  assert.deepEqual(rows(db, 'feedback', '', 'open', 1, 0), [first])
  assert.deepEqual(rows(db, 'feedback', '', 'reviewed', 25, 0), [])
})

test('status changes are scoped, versioned and reopen only on newer releases', t => {
  const db = database(t)
  db.exec(readFileSync(new URL('status.sql', import.meta.url), 'utf8'))
  const update = db.prepare(saveDecision)
  const read = audience => new Map(db.prepare(latestDecisions).all(audience).map(d => [d.issue, d]))
  const old = { id: crypto.randomUUID(), build: 'abc123456789', kind: 'runtime', stage: 'startup',
    exception: 'Error', file: 'entry-12345678.js', line: 42, col: 7, players: 1, sessions: 1, occurrences: 1, latest: now }
  const source = { key: 'src/scene.ts@line:20', published: now - 20 }
  const key = issueKey(old, source)
  const legacy = { ...old, file: null, line: null, col: null, stage: null, exception: null }
  const next = { ...old, build: 'def123456789', file: 'entry-87654321.js', col: 20 }
  assert.equal(update.run('players', key, 0, 'resolved', 'Handled', now, old.build).changes, 1)
  assert.equal(update.run('players', key, 0, 'ignored', '', now, old.build).changes, 0)
  update.run('players', issueKey(legacy, null), 0, 'ignored', 'No stack', now, old.build)
  assert.equal(read('qa').size, 0)
  const decisions = read('players')
  const later = { ...source, published: now + 1 }
  const items = [classify(old, source, decisions), classify(legacy, null, decisions), classify(next, later, decisions)]
  const report = errorReport({ ...filterIssues(items, 'open', 0), graphics: [] })
  assert.deepEqual(report.counts, { all: 3, open: 1, ignored: 1, resolved: 1 })
  assert.equal(report.items[0].status, 'regression')
  assert.equal(report.items[0].note, 'Handled')
  assert.equal(classify({ ...next, latest: now + 100 }, source, decisions).status, 'resolved')
  assert.equal(classify({ ...legacy, build: next.build }, null, decisions).status, 'open')
  update.run('players', key, 1, 'open', '', now + 10, null)
  assert.equal(classify(old, source, read('players')).status, 'open')
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM decisions').get().n, 3)
})

test('dashboard mutations require same-origin JSON and explicit decisions', async () => {
  const origin = 'https://analytics.swarmolish.com'
  const edit = { id: crypto.randomUUID(), status: 'resolved', revision: 0, note: 'Fixed' }
  const request = (from, body) => editRequest(new Request(origin + '/api/error-status', {
    method: 'POST', headers: { Origin: from, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }))
  assert.deepEqual(await request(origin, edit), edit)
  await assert.rejects(request('https://swarmolish.com', edit), RangeError)
  await assert.rejects(request(origin, { ...edit, status: 'regression' }), RangeError)
  await assert.rejects(request(origin, { ...edit, note: 'x'.repeat(501) }), RangeError)
})
