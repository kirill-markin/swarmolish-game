import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { database } from '../tests/analytics-database.mjs'
import { overviewQuery, overviewResult } from './query.ts'
import { trafficRanges } from './traffic.ts'
import { milestones, paths } from './progression.ts'
import { lessons } from '../src/onboarding.ts'
import { chapterIds, questIds } from '../src/quest-ids.ts'

const progression = readFileSync(new URL('./progression.sql', import.meta.url), 'utf8')
const conversion = readFileSync(new URL('./conversion.sql', import.meta.url), 'utf8')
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
    VALUES (?, ?, ?, ?, ?, ?, 'campaign', 'website', ?, 'desktop', 'demo', ?, ?, ?, ?)`)
  let id = 0
  function visit(player, daysAgo, opening, edition) {
    const session = String(++id)
    const start = today - daysAgo * day
    let seq = 0
    function send(offset, type, properties) {
      insert.run(String(++id), start + offset, start + offset, edition?.schema ?? 9, player, session, edition?.build ?? 'build',
        type, JSON.stringify(properties), daysAgo % 2 ? 'explicit' : 'automatic', ++seq)
    }
    send(0, 'game_opened', opening)
    return send
  }
  function progressRows(filters) {
    const { sql, params } = overviewQuery(progression, new URLSearchParams(filters), now)
    return db.prepare(sql).all(...params, JSON.stringify(paths))
  }
  function overview(filters) {
    const { sql, params } = overviewQuery(raw, new URLSearchParams(filters), now)
    const website = overviewQuery(conversion, new URLSearchParams(filters), now)
    return overviewResult(params, db.prepare(sql).all(...params), progressRows(filters), null, db.prepare(website.sql).all(...params))
  }
  return { db, visit, overview }
}

test('website conversions count each page once and link only the matching player, click and active session', t => {
  const { db, overview } = fixture(t)
  const send = db.prepare(`INSERT INTO events
    (event_id, occurred_at, received_at, schema_version, player_id, session_id, campaign_id,
     platform, game_version, device, source, event_type, properties, is_test)
    VALUES (?, ?, ?, 13, ?, ?, 'campaign', 'website', 'build', 'desktop', 'demo', ?, ?, ?)`)
  function event(id, player, session, offset, action, fields) {
    send.run(id, today + offset, today + offset, player, session, action, JSON.stringify(fields), Number(player === 'qa'))
  }
  for (const [player, page] of [['a', 'landing'], ['b', 'bestiary'], ['qa', 'bestiary']]) {
    event(player + '-view', player, 'view', -3, 'site_view', { page })
    event(player + '-click', player, 'view', -2, 'site_play', { page })
    event(player + '-open', player, 'game', 0, 'game_opened', { ...restored, playClick: player + '-click' })
    event(player + '-play', player, 'game', 1, 'play_time', { activeMs: player === 'b' ? 0 : 100 })
  }
  event('repeat', 'a', 'view', -1, 'site_play', { page: 'landing' })
  event('bounce', 'a', 'back', -1, 'site_view', { page: 'landing' })
  event('mismatch', 'a', 'wrong', 0, 'game_opened', { ...fresh, playClick: 'b-click' })
  event('wrong', 'a', 'wrong', 1, 'play_time', { activeMs: 100 })
  event('direct', 'b', 'direct', 0, 'game_opened', fresh)
  event('direct-play', 'b', 'direct', 1, 'play_time', { activeMs: 100 })
  const range = 'from=2026-03-09&to=2026-03-09'
  const result = overview(range)
  assert.equal(result.current.new_players, 0)
  assert.deepEqual(result.conversion, [
    { page: 'landing', views: 2, clicked: 1, clicks: 2, opened: 1, played: 1 },
    { page: 'bestiary', views: 1, clicked: 1, clicks: 1, opened: 1, played: 0 },
  ])
  assert.equal(overview(range + '&audience=qa').conversion[1].played, 1)
  assert.equal(overview('from=2026-03-10').conversion[0].views, 0)
})

test('HTTP reporting splits historical homepage loads from game loads at deployment and caps query length', () => {
  const launch = '2026-03-09T14:00:00Z'
  assert.throws(() => trafficRanges(today - day, now, undefined), /SWARMOLISH_PLAY_LAUNCHED_AT/)
  assert.deepEqual(trafficRanges(today - 31 * day, today, launch), [
    { before: true, start: '2026-02-07T00:00:00Z', end: '2026-03-09T00:00:00Z' },
    { before: true, start: '2026-03-09T00:00:00Z', end: launch },
    { before: false, start: launch, end: '2026-03-10T00:00:00Z' },
  ])
})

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

test('progression follows first IDs across visits, respecting skips, inserted lessons, and late Debug', t => {
  const { visit, overview } = fixture(t)
  const range = 'from=2026-03-08&to=2026-03-08'
  const first = visit('a', 2, fresh)
  first(1, 'lesson_completed', { lesson: 'erase' })
  first(1, 'army_drawn', {})
  first(1, 'lesson_completed', { lesson: 'draw' })
  first(1, 'lesson_completed', { lesson: 'draw' })
  const later = visit('a', 1, restored)
  later(0, 'quest_completed', { quest: 'village' })
  for (const lesson of lessons.slice(1)) {
    if (lesson === 'wizard') {
      later(1, 'tool_selected', { tool: 'moveWizard', via: 'keyboard' })
      later(1, 'wizard_order', { outcome: 'accepted' })
      assert.equal(overview(range).progression.find(row => row.id === 'wizard').completed, 0)
    }
    later(1, 'lesson_completed', { lesson })
  }
  const classic = visit('b', 2, fresh, { schema: 4, build: 'f5c3177e8f71' })
  classic(1, 'army_drawn', {})
  for (const lesson of paths.classic.slice(1)) classic(1, 'lesson_completed', { lesson })
  classic(2, 'lesson_completed', { lesson: 'village' })
  const skip = visit('c', 2, fresh)
  skip(1, 'army_drawn', {})
  skip(2, 'lesson_skipped', { lesson: 'draw' })
  skip(3, 'lesson_completed', { lesson: 'draw' })
  const debug = visit('d', 2, fresh)
  debug(1, 'army_drawn', {})
  debug(2, 'debug_closed', {})
  visit('e', 3, fresh)
  visit('e', 2, restored)
  visit('f', 2, { ...restored, imported: true })
  const unordered = visit('g', 2, restored)
  unordered(1, 'lesson_completed', { lesson: 'draw' })
  unordered(2, 'army_drawn', {})
  const steps = overview(range).progression
  const counts = id => {
    const { eligible, reached, completed, skipped } = steps.find(row => row.id === id)
    return [eligible, reached, completed, skipped]
  }
  assert.deepEqual(counts('opened'), [4, 4, 4, 0])
  assert.deepEqual(counts('draw'), [4, 4, 2, 1])
  assert.deepEqual(counts('closeUpgrades'), [3, 1, 1, 0])
  assert.deepEqual(counts('selectFireball'), [4, 2, 2, 0])
  assert.deepEqual(counts('wizard'), [4, 2, 2, 0])
  assert.deepEqual(counts('trained'), [4, 2, 2, 0])
  assert.deepEqual(counts('missions-1'), [4, 2, 1, 0])
  assert.equal(overview(range + '&audience=qa').progression[1].completed, 1)
  later(2, 'quest_completed', { quest: 'village' })
  later(3, 'quest_completed', { quest: 'village' })
  assert.equal(overview(range).progression.find(row => row.id === 'missions-1').completed, 2)
  assert.deepEqual(counts('missions-2'), [0, 0, 0, 0])
})

test('mission milestones count distinct main and optional quests in any order across versions', t => {
  const { visit, overview } = fixture(t)
  const range = 'from=2026-03-08&to=2026-03-08'
  const first = visit('player', 2, fresh, { schema: 9 })
  first(1, 'army_drawn', {})
  for (const lesson of lessons) first(2, 'lesson_completed', { lesson })
  first(3, 'quest_completed', { quest: 'village' })
  const later = visit('player', 1, restored, { schema: 10 })
  for (const quest of ['castle', 'threat', 'village', 'castle']) later(1, 'quest_completed', { quest })
  const missions = () => overview(range).progression.filter(row => row.id.startsWith('missions-'))
  assert.deepEqual(missions().map(({ id, eligible, reached, completed }) => [id, eligible, reached, completed]), [
    ['missions-1', 1, 1, 1], ['missions-2', 1, 1, 1], ['missions-3', 1, 1, 1],
    ['missions-5', 1, 1, 0], ['missions-10', 1, 0, 0], ['missions-20', 1, 0, 0],
  ])
  for (const quest of questIds) later(2, 'quest_completed', { quest })
  assert.equal(missions().at(-1).completed, 1)
  assert.deepEqual(milestones(99), [1, 2, 3, 5, 10, 20, 40, 80])
})

test('Game completed requires a prior mission and a recorded victory, with optional quests left open', t => {
  const { visit, overview } = fixture(t)
  const range = 'from=2026-03-08&to=2026-03-08'
  const victory = () => overview(range).progression.at(-1)
  function trained(player, edition) {
    const send = visit(player, 2, fresh, edition)
    send(1, 'army_drawn', {})
    for (const lesson of lessons) send(2, 'lesson_completed', { lesson })
    return send
  }
  const old = { schema: 8 }
  trained('legacy', old)(3, 'quest_completed', { quest: 'village' })
  trained('returning', old)(3, 'quest_completed', { quest: 'village' })
  assert.equal(victory().eligible, 0)
  const win = { settlements: 400 }
  const afterUpdate = visit('returning', 1, restored)
  afterUpdate(1, 'campaign_completed', win)
  afterUpdate(2, 'campaign_completed', win)
  const early = trained('early')
  early(3, 'campaign_completed', win)
  early(3, 'quest_completed', { quest: 'village' })
  const skipped = visit('skip', 2, fresh, old)
  skipped(1, 'army_drawn', {})
  skipped(2, 'lesson_skipped', { lesson: 'draw' })
  visit('skip', 1, restored)(1, 'campaign_completed', win)
  const { eligible, reached, completed } = victory()
  assert.deepEqual([eligible, reached, completed], [3, 2, 1])
  early(3, 'campaign_completed', win)
  assert.equal(victory().completed, 2)
  const end = trained('chapters', { schema: 10 })
  for (const quest of chapterIds) end(3, 'quest_completed', { quest })
  assert.equal(victory().reached, 3)
  assert.equal(victory().completed, 2)
  end(4, 'campaign_completed', win)
  assert.equal(victory().completed, 3)
})
