import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { database } from '../tests/analytics-database.mjs'
import { overviewQuery, overviewResult } from './query.ts'

const raw = readFileSync(new URL('./overview.sql', import.meta.url), 'utf8')
const day = 86_400_000
const today = Date.parse('2026-03-10')
const now = today + day / 2
const fresh = { returning: false, imported: false }
const restored = { returning: true, imported: false }

function fixture(t) {
  const db = database(t)
  const insert = db.prepare(`INSERT INTO events
    (event_id, occurred_at, received_at, schema_version, player_id, session_id, campaign_id,
     platform, game_version, device, source, event_type, properties, collection_mode, event_seq)
    VALUES (?, ?, ?, 8, ?, ?, 'campaign', 'website', 'build', 'desktop', 'demo', ?, ?, 'automatic', ?)`)
  let id = 0
  function visit(player, daysAgo, opening) {
    const session = String(++id)
    const start = today - daysAgo * day
    let seq = 0
    function send(offset, type, properties) {
      insert.run(String(++id), start + offset, start + offset, player, session, type, JSON.stringify(properties), ++seq)
    }
    send(0, 'game_opened', opening)
    return send
  }
  function overview(filters) {
    const { sql, params } = overviewQuery(raw, new URLSearchParams(filters), now)
    return overviewResult(params, db.prepare(sql).all(...params))
  }
  return { visit, overview }
}

test('overview compares equal ranges, weights active sessions and isolates the first fresh visit from QA and reloads', t => {
  const { visit, overview } = fixture(t)
  const debug = visit('a', 4, fresh)
  debug(500, 'play_time', { activeMs: 500 })
  debug(600, 'debug_opened', {})
  const first = visit('a', 2, fresh)
  first(2000, 'play_time', { activeMs: 2000 })
  first(3000, 'army_drawn', {})
  first(4000, 'settlement_captured', { site: 0 })
  first(5000, 'settlement_captured', { site: 0 })
  first(day + 1000, 'play_time', { activeMs: 1000 })
  visit('a', 1, restored)(3000, 'settlement_captured', { site: 1 })
  visit('a', 1, restored)(8000, 'play_time', { activeMs: 8000 })
  const second = visit('b', 1, fresh)
  second(1000, 'army_drawn', {})
  second(1000, 'settlement_captured', { site: 0 })
  second(day, 'settlement_captured', { site: 1 })
  second(10000, 'play_time', { activeMs: 10000 })
  const third = visit('c', 1, fresh)
  third(0, 'settlement_captured', { site: 2 })
  third(1, 'army_drawn', {})
  third(2, 'play_time', { activeMs: 0 })
  visit('d', 1, restored)(19000, 'play_time', { activeMs: 19000 })
  visit('e', 1, { ...restored, imported: true })(5000, 'play_time', { activeMs: 5000 })
  visit('f', 3, fresh)(5000, 'play_time', { activeMs: 5000 })
  visit('g', 20, fresh)(5000, 'play_time', { activeMs: 5000 })

  const range = 'from=2026-03-08&to=2026-03-09'
  const { current, previous, daily } = overview(range)
  assert.deepEqual([current.new_players, current.opened, current.drew, current.captured, current.captured_two], [4, 3, 3, 2, 1])
  assert.deepEqual([current.dau, current.wau, current.mau], [3, 4, 5])
  assert.deepEqual([current.avg_seconds, current.median_seconds, current.sessions_per_player], [10, 9, 1.33])
  assert.deepEqual([previous.new_players, previous.dau, previous.median_seconds], [1, 1, 5])
  assert.deepEqual(daily, [
    { date: '2026-03-08', new_players: 1, dau: 1, avg_seconds: 2 },
    { date: '2026-03-09', new_players: 3, dau: 3, avg_seconds: 9.5 },
  ])
  const qa = overview(range + '&audience=qa')
  assert.equal(qa.previous.avg_seconds, 0.5)
  assert.equal(qa.current.new_players, 0)
  assert.equal(qa.current.median_seconds, null)
})

test('retention groups by completed exact return dates and follows the first active day across periods', t => {
  const { visit, overview } = fixture(t)
  for (const n of [1, 7, 30]) {
    visit('returned' + n, n + 4, fresh)
    visit('returned' + n, n + 1, restored)(500, 'play_time', { activeMs: 500 })
    visit('returned' + n, 1, restored)(1000, 'play_time', { activeMs: 1000 })
    visit('missed' + n, n + 1, fresh)(500, 'play_time', { activeMs: 500 })
    visit('missed' + n, 0, restored)(1000, 'play_time', { activeMs: 1000 })
  }
  const { current, daily } = overview('from=2026-03-09&to=2026-03-10')
  for (const n of [1, 7, 30]) {
    assert.equal(current['eligible_' + n], 2)
    assert.equal(current['retained_' + n], 1)
  }
  assert.equal(daily[0].new_players, 0)
  const empty = overview('from=2025-01-01&to=2025-12-31')
  assert.equal(empty.daily.length, 365)
  assert.equal(empty.current.eligible_1, 0)
  assert.equal(empty.current.avg_seconds, null)
  assert.equal(empty.current.sessions_per_player, null)
})

test('rolling activity ends on the selected day even when the period exceeds 30 days', t => {
  const { visit, overview } = fixture(t)
  visit('old', 30, fresh)(5000, 'play_time', { activeMs: 5000 })
  const { current, previous, daily } = overview('from=2026-03-10&to=2026-03-10')
  assert.equal(daily.length, 1)
  assert.equal(current.mau, 0)
  assert.equal(previous.mau, 1)
  const long = overview('from=2025-03-10&to=2026-03-10')
  assert.equal(long.daily.length, 366)
  assert.equal(long.current.median_seconds, 5)
  assert.deepEqual([long.current.dau, long.current.wau, long.current.mau], [0, 0, 0])
})

test('overview defaults to seven UTC days for players and rejects ambiguous or invalid requests', () => {
  const now = Date.parse('2027-01-03T11:00:00Z')
  const query = filters => overviewQuery('SELECT 1', new URLSearchParams(filters), now)
  assert.deepEqual(query(''), {
    sql: 'SELECT 1', params: [Date.parse('2026-12-28'), Date.parse('2027-01-04'), now],
  })
  for (const filters of [
    'audience=all', 'audience=players&audience=qa', 'sql=SELECT+1', 'to=2027-01-04',
    'from=2026-02-29', 'from=2027-01-03&to=2027-01-02', 'from=2026-01-01&to=2027-01-02',
  ]) assert.throws(() => query(filters), RangeError)
})
