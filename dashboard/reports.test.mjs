import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { database } from '../tests/analytics-database.mjs'
import { overviewQuery } from './query.ts'
import { detail, failure, feedback } from './reports.ts'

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
  const groups = rows(db, 'errors', '', 25, 0).map(failure)
  assert.equal(groups.length, 3)
  assert.equal(groups[0].id, latest)
  assert.deepEqual(groups.map(g => [g.players, g.sessions, g.occurrences, g.col]),
    [[2, 3, 3, 7], [1, 1, 1, null], [1, 1, 1, 8]])
  assert.equal(rows(db, 'errors', 'audience=qa', 25, 0)[0].id, debug)
  assert.equal(rows(db, 'error-detail', '', debug).length, 0)
  assert.equal(rows(db, 'error-detail', 'audience=qa', debug).length, 1)
  const [row] = rows(db, 'error-detail', '', latest)
  const example = detail({ ...row, actions: JSON.parse(row.actions), frames: JSON.parse(row.frames) })
  assert.deepEqual(example.frames, [frame])
  assert.deepEqual(example.actions, ['wizard_order', 'army_drawn'])
  assert.equal('player_id' in row || 'session_id' in row, false)
})

test('inbox pages exclude screenshots and keep messages separate from gameplay', t => {
  const db = database(t)
  const insert = db.prepare(`INSERT INTO feedback (id, created_at, category, message, email, screenshot, build, device)
    VALUES (?, ?, 'bug', ?, '', ?, '0123456789ab', 'mobile')`)
  insert.run(crypto.randomUUID(), now, '<markup>', 'image')
  insert.run(crypto.randomUUID(), now - 10, 'older', '')
  insert.run(crypto.randomUUID(), now - 10 * 86_400_000, 'outside', '')
  const [first] = rows(db, 'feedback', '', 1, 0)
  assert.equal('screenshot' in first, false)
  assert.equal(feedback(first).attached, 1)
  assert.equal(feedback(first).message, '<markup>')
  const older = rows(db, 'feedback', '', 25, 1).map(feedback)
  assert.equal(older.length, 1)
  assert.equal(older[0].attached, 0)
})
