import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { readQuery, reportQuery } from '../scripts/analytics-query.ts'

function analytics(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  for (const migration of ['0001_analytics', '0002_analytics_history']) {
    db.exec(readFileSync(new URL('../migrations/' + migration + '.sql', import.meta.url), 'utf8'))
  }
  const insert = db.prepare(`INSERT INTO events
    (event_id, occurred_at, received_at, schema_version, player_id, session_id, campaign_id,
     platform, game_version, device, source, event_type, properties)
    VALUES (?, ?, ?, 2, ?, ?, 'campaign', 'website', 'source', 'desktop', 'demo', ?, ?)`)
  const day = 86400000
  const today = Math.floor(Date.now() / day) * day
  let id = 0
  function visit(player, daysAgo, opening) {
    const time = today - daysAgo * day
    const session = String(++id)
    const event = (type, data) => insert.run(String(++id), time, time, player, session, type, JSON.stringify(data))
    if (opening) event('game_opened', opening)
    return event
  }
  function report(...args) {
    const { sql, params } = reportQuery(args)
    return db.prepare(sql).all(...params)
  }
  return { db, visit, report }
}

const fresh = { returning: false, imported: false }
const restored = { returning: true, imported: false }
const imported = { returning: true, imported: true }

test('retention counts players once per UTC day and excludes imports, idle visits and incomplete days', t => {
  const { visit, report } = analytics(t)
  for (const player of ['a', 'b']) visit(player, 31, fresh)('play_time', { activeMs: 1200 })
  for (const daysAgo of [30, 30, 24, 17, 1]) visit('a', daysAgo, restored)('play_time', { activeMs: 100 })
  visit('b', 30, restored)('game_ready', { loadMs: 20 })
  visit('b', 24, imported)('play_time', { activeMs: 150 })
  visit('c', 1, fresh)('play_time', { activeMs: 1000 })
  visit('c', 0, restored)('play_time', { activeMs: 1000 })
  visit('d', 40, imported)('play_time', { activeMs: 1200 })
  const results = report('retention', '14')
  assert.deepEqual(results.map(r => r.day_number), [30, 14, 7, 1])
  assert.ok(results.every(r => r.players === 2 && r.retained === 1 && r.retention_pct === 50))
  assert.equal(report('retention').length, 3)
})

test('long-term returns appear on the first page even with years of daily cohorts', t => {
  const { visit, report } = analytics(t)
  for (let day = 2; day <= 400; day++) visit(String(day), day, fresh)('play_time', { activeMs: 100 })
  visit('366', 1, restored)('play_time', { activeMs: 100 })
  visit('181', 1, restored)('play_time', { activeMs: 100 })
  const first = report('retention', '365')
  assert.equal(first.length, 1000)
  assert.equal(first.find(row => row.day_number === 365).retained, 1)
  assert.equal(report('retention', '180').find(row => row.day_number === 180).retained, 1)
  const all = first.concat(report('retention', '365', '2'))
  assert.equal(all.length, 399 + 393 + 370 + 35)
  assert.equal(new Set(all.map(row => row.cohort_utc + '/' + row.day_number)).size, all.length)
})

test('reports distinguish imports and first visits and sum incremental time, combat and economy data', t => {
  const { visit, report } = analytics(t)
  const play = visit('a', 5, fresh)
  play('game_ready', { loadMs: 140 })
  play('army_drawn', {})
  play('lesson_completed', { lesson: 'draw' })
  play('game_paused', {})
  play('game_resumed', {})
  play('music_regenerated', {})
  play('audio_changed', { kind: 'effects', percent: 0 })
  play('settlement_captured', { kind: 'Village', site: 3, difficulty: 1, points: 2, balance: 2 })
  play('upgrade_purchased', { reward: 'fireball', kind: 'spell', cost: 1 })
  for (let i = 0; i < 2; i++) {
    play('play_time', { activeMs: 30000 })
    play('combat_totals', { counts: { 'summoned:Imp': 6, 'fallen:Imp': 1 } })
  }
  play('performance_sample', { frames: 20, elapsedMs: 1000, fps: 20 })
  play('performance_sample', { frames: 120, elapsedMs: 2000, fps: 60 })
  visit('a', 3, restored)('army_drawn', {})
  visit('b', 2, imported)('combat_totals', { counts: { 'summoned:Imp': 100 } })
  visit('c', 1, null)('game_error', { kind: 'load' })

  const sessions = report('sessions')
  assert.equal(sessions.length, 3)
  const start = sessions.find(r => !r.imported && !r.restored)
  assert.equal(start.avg_active_seconds, 60)
  assert.equal(start.played_one_minute, 1)
  assert.deepEqual([start.active_players, start.pauses, start.resumes], [1, 1, 1])
  const [funnel] = report('onboarding')
  assert.deepEqual([funnel.opened, funnel.drew_army, funnel.captured_settlement, funnel.captured_two], [1, 1, 1, 0])
  const [lesson] = report('lessons')
  assert.deepEqual([lesson.lesson, lesson.reached, lesson.last_observed], ['draw', 1, 1])
  const gameplay = report('gameplay')
  assert.equal(gameplay.find(r => r.event_type === 'music_regenerated').actions, 1)
  assert.equal(gameplay.find(r => r.kind === 'effects').avg_volume_after_change, 0)
  assert.equal(gameplay.find(r => r.kind === 'Village').points_earned, 2)
  assert.equal(gameplay.find(r => r.reward === 'fireball').points_spent, 1)
  const combat = report('combat').filter(r => r.counter === 'summoned:Imp')
  assert.deepEqual(combat.map(r => [r.imported, r.total]), [[1, 100], [0, 12]])
  const [fps, error] = report('health')
  assert.equal(fps.fps, 46.7)
  assert.equal(fps.samples_below_30_fps, 1)
  assert.equal(error.error_kind, 'load')
})

test('the SQL reader only executes a single subquery', t => {
  const { db } = analytics(t)
  const run = input => db.prepare(readQuery(input)).get()
  assert.throws(() => run('SELECT 1; DELETE FROM analytics_control'))
  assert.throws(() => run('WITH x AS (SELECT 1) DELETE FROM analytics_control'))
  assert.throws(() => reportQuery(['../migrations/0001_analytics']))
  for (const value of ['0', '-1', '1.5', '14days', '9007199254740992']) {
    assert.throws(() => reportQuery(['retention', value]))
    assert.throws(() => reportQuery(['retention', '90', value]))
  }
  assert.throws(() => reportQuery(['sessions', '90']))
  assert.equal(run('WITH x AS (SELECT * FROM analytics_control) SELECT enabled FROM x;').enabled, 1)
})
