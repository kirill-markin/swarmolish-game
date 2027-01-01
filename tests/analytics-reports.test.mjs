import assert from 'node:assert/strict'
import test from 'node:test'
import { readQuery, reportQuery } from '../scripts/analytics-query.ts'
import { database } from './analytics-database.mjs'

function analytics(t) {
  const db = database(t)
  const insert = db.prepare(`INSERT INTO events
    (event_id, occurred_at, received_at, schema_version, player_id, session_id, campaign_id,
     platform, game_version, device, source, event_type, properties, collection_mode, event_seq)
    VALUES (?, ?, ?, 6, ?, ?, 'campaign', 'website', 'source', 'desktop', 'demo', ?, ?, 'automatic', ?)`)
  const day = 86400000
  const today = Math.floor(Date.now() / day) * day
  let id = 0
  function visit(player, daysAgo, opening) {
    const time = today - daysAgo * day
    const session = String(++id)
    let seq = 0
    const event = (type, data) => insert.run(String(++id), time, time, player, session, type, JSON.stringify(data), ++seq)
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
  play('lesson_started', { lesson: 'draw' })
  play('lesson_completed', { lesson: 'draw' })
  play('lesson_started', { lesson: 'erase' })
  play('lesson_skipped', { lesson: 'erase' })
  play('game_paused', { reason: 'menu' })
  play('menu_opened', { menu: 'settings' })
  play('game_resumed', {})
  play('music_regenerated', {})
  play('audio_changed', { kind: 'effects', percent: 0 })
  play('settlement_captured', { kind: 'Village', site: 3, difficulty: 1, points: 2, balance: 2 })
  play('upgrade_purchased', { reward: 'fireball', kind: 'spell', cost: 1 })
  for (let i = 0; i < 2; i++) {
    play('play_time', { activeMs: 30000 })
    play('camera_activity', { pans: 3, zooms: 2, overviewEntries: 1 })
    play('troops_erased', { count: 4 })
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
  const lessons = report('lessons')
  const draw = lessons.find(r => r.lesson === 'draw')
  const erase = lessons.find(r => r.lesson === 'erase')
  assert.deepEqual([draw.started, draw.reached, draw.last_observed], [1, 1, 1])
  assert.deepEqual([erase.started, erase.reached, erase.skipped, erase.last_observed], [1, 0, 1, 0])
  const gameplay = report('gameplay')
  assert.equal(gameplay.find(r => r.event_type === 'game_paused').kind, 'menu')
  assert.equal(gameplay.find(r => r.event_type === 'menu_opened').kind, 'settings')
  const camera = gameplay.find(r => r.event_type === 'camera_activity')
  assert.deepEqual([camera.pans, camera.zooms, camera.overview_entries], [6, 4, 2])
  assert.equal(gameplay.find(r => r.event_type === 'troops_erased').troops_erased, 8)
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

test('Journal milestones count fresh visits once and distinguish tracking from completion', t => {
  const { visit, report } = analytics(t)
  const play = visit('a', 1, fresh)
  play('menu_opened', { menu: 'journal' })
  play('journal_tab_selected', { tab: 'upgrades' })
  play('journal_tab_selected', { tab: 'kingdom' })
  play('journal_tab_selected', { tab: 'bestiary' })
  play('bestiary_category_selected', { category: 'materials' })
  for (const starred of [true, false, true]) play('quest_tracking_changed', { quest: 'village', starred })
  play('quest_target_focused', { quest: 'village' })
  const legacy = visit('b', 1, fresh)
  legacy('menu_opened', { menu: 'upgrades' })
  legacy('quest_completed', { quest: 'village' })
  visit('a', 0, restored)('quest_completed', { quest: 'village' })
  const [first] = report('onboarding')
  assert.deepEqual([first.opened_journal, first.starred_quest, first.completed_quest], [1, 1, 1])
  assert.equal(first.opened_upgrades, 2)
  const rows = report('gameplay')
  assert.deepEqual(rows.filter(r => r.event_type === 'quest_tracking_changed').map(r => [r.starred, r.actions]),
    [[1, 2], [0, 1]])
  assert.equal(rows.find(r => r.event_type === 'quest_completed').actions, 2)
  assert.equal(rows.find(r => r.event_type === 'quest_target_focused').kind, 'village')
  assert.deepEqual(rows.filter(r => r.event_type === 'journal_tab_selected').map(r => r.kind).sort(),
    ['bestiary', 'kingdom', 'upgrades'])
  assert.equal(rows.find(r => r.event_type === 'bestiary_category_selected').kind, 'materials')
})

test('focus, menus and idle time overlap, and only the final snapshot counts per session', t => {
  const { db, visit, report } = analytics(t)
  const old = visit('b', 2, fresh)
  old('lesson_completed', { lesson: 'starQuest' })
  db.exec('UPDATE events SET schema_version = 4')
  const play = visit('a', 1, fresh)
  play('lesson_started', { lesson: 'starQuest' })
  play('menu_opened', { menu: 'journal' })
  play('session_activity', { focusedMs: 55000, interfaceMs: 55000, idleMs: 0 })
  play('session_snapshot', { screen: 'bestiary', lesson: 'starQuest', owned: 1, points: 2, questTracked: false })
  play('session_backgrounded', {})
  play('session_foregrounded', {})
  play('lesson_timing', { lesson: 'starQuest', focusedMs: 70000, otherScreenMs: 56000, idleMs: 5000 })
  play('lesson_completed', { lesson: 'starQuest' })
  play('menu_closed', { menu: 'journal', focusedMs: 70000 })
  play('play_time', { activeMs: 10000 })
  play('session_activity', { focusedMs: 25000, interfaceMs: 15000, idleMs: 5000 })
  play('session_snapshot', { screen: 'battle', lesson: 'none', owned: 1, points: 1, questTracked: true })
  play('performance_sample', { frames: 500, elapsedMs: 5000, fps: 100, slowFrames: 2, maxFrameMs: 120 })
  play('performance_sample', { frames: 500, elapsedMs: 5000, fps: 100, slowFrames: 1, maxFrameMs: 80 })
  const [session] = report('sessions')
  assert.deepEqual([session.opens, session.measured_sessions, session.foreground_returns], [2, 1, 1])
  assert.deepEqual([session.avg_focused_seconds, session.avg_interface_seconds, session.avg_idle_seconds], [80, 70, 5])
  const [lesson] = report('lessons')
  assert.deepEqual([lesson.reached, lesson.measured_sessions, lesson.avg_lesson_screen_seconds,
    lesson.avg_other_screen_seconds, lesson.avg_idle_seconds], [2, 1, 14, 56, 5])
  const states = report('last-state')
  assert.equal(states.length, 1)
  assert.deepEqual([states[0].screen, states[0].quest_tracked, states[0].avg_points], ['battle', 1, 1])
  assert.equal(report('gameplay').find(r => r.event_type === 'menu_closed').avg_menu_focused_seconds, 70)
  const [health] = report('health')
  assert.deepEqual([health.slow_frames, health.max_frame_ms], [3, 120])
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

test('test traffic stays queryable but never creates a first visit, cohort or report row', t => {
  const { db, visit, report } = analytics(t)
  for (const days of [10, 9, 8]) {
    const play = visit('a', days, fresh)
    play('play_time', { activeMs: 800 })
    play('lesson_completed', { lesson: 'draw' })
    play('game_error', { kind: 'load' })
    play('combat_totals', { counts: { 'fallen:Imp': 1 } })
    play('settlement_attempt_started', { site: 0, kind: 'Farmstead', difficulty: 1 })
    play('session_snapshot', { screen: 'battle', lesson: 'none', owned: 0, points: 0, questTracked: false })
    if (days === 10) db.exec("UPDATE events SET schema_version = 2, event_seq = NULL, collection_mode = 'unknown', source = 'kirill_test'")
    if (days === 9) db.exec("UPDATE events SET is_test = 1 WHERE source = 'demo'")
    if (days === 8) {
      play('debug_opened', {})
      play('play_time', { activeMs: 200 })
    }
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 23)
  assert.deepEqual(db.prepare('SELECT is_test, is_kirill_test, is_debug FROM test_sessions ORDER BY 1, 2').all()
    .map(row => Object.values(row)), [[0, 0, 1], [0, 1, 0], [1, 0, 0]])
  for (const name of ['sessions', 'gameplay', 'combat', 'health', 'attempts', 'delivery', 'retention', 'lessons', 'last-state', 'onboarding']) {
    assert.deepEqual(report(name), [], name)
  }
  const play = visit('a', 2, fresh)
  play('play_time', { activeMs: 100 })
  play('lesson_completed', { lesson: 'erase' })
  assert.equal(report('onboarding')[0].opened, 1)
  assert.deepEqual(report('lessons').map(r => r.lesson), ['erase'])
  assert.equal(report('retention').length, 1)
})

test('a late Debug marker excludes only its own session, even if the opening action was lost', t => {
  const { db, visit, report } = analytics(t)
  const play = visit('a', 5, fresh)
  play('play_time', { activeMs: 100 })
  visit('b', 5, fresh)('play_time', { activeMs: 200 })
  db.exec("UPDATE events SET session_id = (SELECT session_id FROM events WHERE player_id = 'a') WHERE player_id = 'b'")
  assert.equal(report('sessions')[0].opens, 2)
  play('debug_closed', {})
  play('game_error', { kind: 'runtime' })
  assert.equal(report('sessions')[0].opens, 1)
  assert.equal(db.prepare('SELECT player_id FROM player_openings').get().player_id, 'b')
  assert.deepEqual(report('health'), [])

  db.exec("UPDATE events SET is_debug = 1 WHERE player_id = 'b' AND event_type = 'play_time'")
  assert.deepEqual(report('sessions'), [])
  db.exec("UPDATE events SET is_test = 1, source = 'kirill_test' WHERE player_id = 'b'")
  const flags = db.prepare("SELECT is_test, is_kirill_test, is_debug FROM test_sessions WHERE player_id = 'b'").get()
  assert.deepEqual(Object.values(flags), [1, 1, 1])
})

test('attempts pair across reloads, count retries and keep unfinished sites separate', t => {
  const { visit, report } = analytics(t)
  const start = visit('a', 4, fresh)
  const target = { site: 3, kind: 'Village', difficulty: 2 }
  start('settlement_attempt_started', target)
  start('settlement_attempt_started', { ...target, site: 4 })
  start('settlement_progress', { site: 3, buildingsLeft: 5, buildingsTotal: 7, defendersLeft: 2 })
  start('settlement_progress', { site: 4, buildingsLeft: 3, buildingsTotal: 4, defendersLeft: 5 })
  start('settlement_attempt_ended', { site: 3, outcome: 'retreat' })
  start('settlement_attempt_started', target)
  const resume = visit('a', 3, restored)
  resume('settlement_progress', { site: 4, buildingsLeft: 1, buildingsTotal: 4, defendersLeft: 0 })
  resume('settlement_attempt_ended', { site: 3, outcome: 'victory' })
  resume('settlement_attempt_started', { ...target, site: 4 })
  const [village, unfinished] = report('attempts')
  assert.deepEqual([village.site, village.attempts, village.retries, village.victories, village.retreats, village.unfinished],
    [3, 2, 1, 1, 1, 0])
  assert.equal(village.unfinished_with_progress, 0)
  assert.deepEqual([unfinished.site, unfinished.unfinished, unfinished.unfinished_with_progress], [4, 2, 1])
  assert.deepEqual([unfinished.avg_buildings_left, unfinished.avg_buildings_total, unfinished.avg_defenders_left], [1, 4, 0])
})

test('progress across reloads without a start forms a separate attempt after each outcome', t => {
  const { visit, report } = analytics(t)
  const progress = { site: 1, buildingsLeft: 2, buildingsTotal: 2, defendersLeft: 6 }
  const target = { site: 1, kind: 'Village', difficulty: 2 }
  const play = visit('a', 2, restored)
  play('settlement_progress', progress)
  const resume = visit('a', 1, restored)
  resume('settlement_progress', progress)
  resume('settlement_attempt_ended', { site: 1, outcome: 'retreat' })
  resume('settlement_attempt_ended', { site: 1, outcome: 'victory' })
  resume('settlement_progress', { ...progress, buildingsLeft: 1 })
  resume('settlement_attempt_started', target)
  const [orphan, started] = report('attempts')
  assert.equal(orphan.origin, 'resumed_without_start')
  assert.deepEqual([orphan.attempts, orphan.retreats, orphan.victories, orphan.unfinished], [3, 1, 1, 1])
  assert.equal(orphan.avg_buildings_left, 1)
  assert.deepEqual([orphan.kind, orphan.difficulty, orphan.avg_wall_seconds, orphan.avg_observed_active_seconds],
    [null, null, null, null])
  assert.equal(started.origin, 'started')
  assert.deepEqual([started.retries, started.attempts, started.timed_attempts, started.active_samples], [0, 1, 0, 0])
})

test('battle times clip overlapping play intervals at both ends and leave unmeasured play unknown', t => {
  const { db, visit, report } = analytics(t)
  for (const player of ['a', 'b']) {
    const start = visit(player, 2, fresh)
    start('settlement_attempt_started', { site: 1, kind: 'Village', difficulty: 2 })
    if (player === 'a') {
      start('play_time', { activeMs: 12000 })
      visit(player, 2, restored)('play_time', { activeMs: 1000 })
    }
    const resume = visit(player, 1, restored)
    resume('settlement_attempt_ended', { site: 1, outcome: 'victory' })
    if (player === 'a') resume('play_time', { activeMs: 4500 })
  }
  db.exec(`UPDATE events SET occurred_at = occurred_at + CASE event_type
    WHEN 'game_opened' THEN 0 WHEN 'play_time' THEN 12000 ELSE 10000 END`)
  const [result] = report('attempts')
  assert.deepEqual([result.timed_attempts, result.avg_wall_seconds], [2, 86400])
  assert.deepEqual([result.active_samples, result.avg_observed_active_seconds], [1, 4.5])
})

test('delivery detects missing opening numbers and repeated numbers independently per session', t => {
  const { db, visit, report } = analytics(t)
  const play = visit('a', 1, null)
  play('game_paused', { reason: 'manual' })
  play('game_resumed', {})
  db.exec('UPDATE events SET event_seq = 3')
  visit('a', 0, restored)('session_backgrounded', {})
  const [row] = report('delivery')
  assert.deepEqual([row.sessions, row.received_events, row.sessions_with_gaps, row.missing_numbers, row.repeated_numbers],
    [2, 4, 1, 2, 1])
})
