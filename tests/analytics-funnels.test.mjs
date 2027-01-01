import assert from 'node:assert/strict'
import test from 'node:test'
import { reportQuery } from '../scripts/analytics-query.ts'
import { database } from './analytics-database.mjs'

const fresh = { returning: false, imported: false }
const restored = { returning: true, imported: false }
const imported = { returning: true, imported: true }

function analytics(t) {
  const db = database(t)
  const insert = db.prepare(`INSERT INTO events
    (event_id, occurred_at, received_at, schema_version, player_id, session_id, campaign_id,
     platform, game_version, device, source, event_type, properties, collection_mode, event_seq)
    VALUES (?, ?, ?, 6, ?, ?, ?, 'website', ?, 'desktop', 'demo', ?, ?, 'automatic', ?)`)
  const day = 86400000
  const today = Math.floor(Date.now() / day) * day
  let id = 0
  function visit(player, campaign, build, daysAgo, opening) {
    const session = String(++id)
    let seq = 0
    function send(ms, type, data) {
      const time = today - daysAgo * day + ms
      insert.run(String(++id), time, time, player, session, campaign, build, type, JSON.stringify(data), ++seq)
    }
    send(0, 'game_opened', opening)
    return send
  }
  function report(name) {
    return db.prepare(reportQuery([name]).sql).all()
  }
  return { visit, report }
}

test('first five minutes keep the whole cohort and activation follows ordered, distinct captures across reloads', t => {
  const { visit, report } = analytics(t)
  const start = visit('a', 'one', 'abc', 5, fresh)
  start(400, 'game_ready', { loadMs: 400 })
  start(59999, 'army_drawn', {})
  start(60000, 'settlement_captured', { site: 0 })
  start(61000, 'play_time', { activeMs: 2000 })
  start(299999, 'lesson_completed', { lesson: 'draw' })
  start(300000, 'upgrade_purchased', { cost: 1 })
  start(301000, 'play_time', { activeMs: 2000 })
  visit('a', 'one', 'def', 4, restored)(1000, 'settlement_captured', { site: 1 })
  const duplicate = visit('b', 'one', 'def', 4, fresh)
  duplicate(1, 'army_drawn', {})
  duplicate(2, 'settlement_captured', { site: 1 })
  duplicate(2, 'upgrade_purchased', { cost: 1 })
  duplicate(3, 'settlement_captured', { site: 1 })
  visit('b', 'two', 'def', 3, restored)(1, 'settlement_captured', { site: 2 })
  const disordered = visit('c', 'one', 'abc', 4, fresh)
  disordered(1, 'upgrade_purchased', { cost: 1 })
  disordered(1, 'army_drawn', {})
  disordered(1, 'settlement_captured', { site: 1 })
  disordered(1, 'settlement_captured', { site: 2 })
  visit('d', 'one', 'abc', 4, imported)
  visit('d', 'two', 'abc', 3, fresh)
  visit('e', 'one', 'abc', 4, fresh)(500, 'debug_opened', {})
  const minutes = report('first-five')
  assert.deepEqual(minutes.map(r => [r.minute, r.first_visits, r.captured_settlement, r.bought_upgrade]),
    [[1, 3, 2, 2], [2, 3, 1, 0], [3, 3, 0, 0], [4, 3, 0, 0], [5, 3, 0, 0]])
  assert.deepEqual(minutes.map(r => r.active_players), [1, 1, 0, 0, 1])
  assert.equal(minutes[0].drew_army, 3)
  assert.equal(minutes[4].completed_lesson, 1)
  const [row] = report('activation')
  assert.deepEqual([row.opened, row.drew_army, row.captured_settlement, row.bought_upgrade,
    row.captured_another, row.activation_pct], [3, 3, 3, 2, 1, 33.3])
})

test('engagement uses positive play deltas in UTC windows and builds weight frames, sessions and errors separately', t => {
  const { visit, report } = analytics(t)
  const play = visit('a', 'one', 'abc', 0, fresh)
  play(0, 'play_time', { activeMs: 30000 })
  play(0, 'play_time', { activeMs: 30000 })
  play(0, 'performance_sample', { frames: 40, elapsedMs: 2000 })
  play(0, 'performance_sample', { frames: 60, elapsedMs: 1000 })
  play(0, 'game_error', { kind: 'runtime' })
  play(0, 'game_error', { kind: 'runtime' })
  visit('a', 'one', 'def', 0, restored)(0, 'play_time', { activeMs: 1 })
  visit('b', 'one', 'def', 6, fresh)(0, 'play_time', { activeMs: 300000 })
  visit('c', 'one', 'def', 7, fresh)(0, 'play_time', { activeMs: 900000 })
  visit('d', 'one', 'def', 30, fresh)(0, 'play_time', { activeMs: 25 })
  visit('e', 'one', 'abc', 0, fresh)(0, 'game_ready', { loadMs: 60 })
  visit('f', 'one', 'abc', 0, imported)(0, 'play_time', { activeMs: 500 })
  const debug = visit('g', 'one', 'abc', 0, fresh)
  debug(0, 'play_time', { activeMs: 20 })
  debug(0, 'debug_opened', {})
  const windows = report('engagement')
  assert.deepEqual(windows.map(r => [r.days, r.active_players, r.active_sessions, r.sessions_per_player]),
    [[1, 1, 2, 2], [7, 2, 3, 1.5], [30, 3, 4, 1.33]])
  const month = windows[2]
  assert.deepEqual([month.under_one_minute, month.one_to_five_minutes, month.five_to_fifteen_minutes,
    month.fifteen_minutes_or_more], [1, 1, 1, 1])
  const builds = report('builds')
  assert.equal(builds.length, 3)
  const row = builds.find(r => r.game_version === 'abc')
  assert.deepEqual([row.opens, row.active_sessions, row.avg_active_seconds, row.ready, row.fps, row.with_errors],
    [2, 1, 30, 1, 33.3, 1])
})
