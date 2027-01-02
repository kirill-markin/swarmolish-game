import assert from 'node:assert/strict'
import test from 'node:test'
import { attribution, websiteParams } from '../src/analytics-attribution.ts'
import { playKey, takePlayClick } from '../src/analytics-access.ts'
import { reportQuery } from '../scripts/analytics-query.ts'
import { database } from './analytics-database.mjs'

function history(t) {
  const db = database(t)
  const insert = db.prepare(`INSERT INTO events
    (event_id, occurred_at, received_at, schema_version, player_id, session_id, campaign_id,
     platform, game_version, device, source, event_type, properties, event_seq)
    VALUES (?, ?, ?, ?, ?, ?, 'world', 'website', 'source', 'desktop', ?, ?, ?, ?)`)
  let id = 0
  function visit(player, time, source, opening) {
    const session = String(++id)
    const version = 'campaign' in opening ? 8 : 6
    let seq = 0
    const event = (type, data) =>
      insert.run(String(++id), time, time, version, player, session, source, type, JSON.stringify(data), ++seq)
    event('game_opened', opening)
    return event
  }
  const report = name => db.prepare(reportQuery([name]).sql).all()
  return { visit, report }
}

const old = { imported: false, returning: true }
const direct = { ...old, medium: '', campaign: '', content: '' }
const post = { ...direct, returning: false, medium: 'social', campaign: 'testers', content: 'post-a' }
const day = 86400000

test('acquisition keeps first touch through reloads and uses complete UTC days from first active play', t => {
  const { visit, report } = history(t)
  const today = Math.floor(Date.now() / day) * day
  visit('a', today - 12 * day, 'direct', direct)('debug_opened', {})
  visit('a', today - 11 * day, 'direct', { ...direct, imported: true })('play_time', { activeMs: 1000 })
  const first = visit('a', today - 10 * day, 'reddit', post)
  first('army_drawn', {})
  first('play_time', { activeMs: 65000 })
  for (const days of [9, 9, 3]) visit('a', today - days * day, 'direct', direct)('play_time', { activeMs: 1000 })
  visit('b', today - 3 * day, 'reddit', post)
  visit('b', today - day, 'direct', direct)('play_time', { activeMs: 1000 })
  visit('b', today, 'direct', direct)('play_time', { activeMs: 1000 })
  visit('c', today - 9 * day, 'reddit', post)('play_time', { activeMs: 1000 })
  visit('c', today - 8 * day, 'direct', { ...direct, imported: true })('play_time', { activeMs: 1000 })
  visit('d', today, 'reddit', { ...post, content: 'post-b' })
  visit('e', today, 'direct', old)
  visit('f', today, 'direct', direct)
  const rows = report('acquisition')
  assert.equal(rows.length, 4)
  const [group] = rows
  assert.deepEqual([group.source, group.medium, group.campaign, group.content], ['reddit', 'social', 'testers', 'post-a'])
  assert.deepEqual([group.players, group.active_players, group.drew_army, group.played_one_minute, group.avg_first_active_seconds],
    [3, 3, 1, 1, 22])
  assert.deepEqual([group.d1_eligible, group.d1_retained, group.d1_pct, group.d7_eligible, group.d7_pct], [2, 1, 50, 2, 50])
  assert.deepEqual(rows.filter(r => r.source === 'direct').map(r => r.campaign), [null, ''])
  assert.equal(rows.find(r => r.content === 'post-b').d1_pct, null)
})

test('drop-off retains the last discrete action and snapshot, with later opens distinct from active returns', t => {
  const { visit, report } = history(t)
  const now = Date.now()
  for (const player of ['a', 'b', 'c']) {
    const play = visit(player, now - day, 'reddit', post)
    play('session_snapshot', { screen: 'battle', lesson: 'draw' })
    play('army_drawn', {})
    play('tool_selected', { tool: 'imp', via: 'hotbar' })
    play('kingdom_action', { kind: 'autoFound' })
    play('kingdom_action', { kind: 'secondLife' })
    play('session_snapshot', { screen: 'paused', lesson: 'erase', lastAction: 'draw' })
    play('session_backgrounded', {})
    if (player === 'c') play('debug_closed', {})
  }
  visit('a', now, 'direct', direct)('play_time', { activeMs: 30 })
  visit('b', now, 'direct', direct)
  visit('d', now - day, 'direct', old)
  visit('d', now, 'direct', direct)('debug_opened', {})
  const rows = report('drop-off')
  assert.equal(rows.length, 2)
  const [known, unknown] = rows
  assert.deepEqual([known.last_action, known.screen, known.lesson], ['tool_selected', 'paused', 'erase'])
  assert.deepEqual([known.action_detail, known.last_intent, unknown.last_intent], ['imp', 'draw', null])
  assert.deepEqual([known.sessions, known.reopened, known.played_again], [2, 2, 1])
  assert.deepEqual([unknown.last_action, unknown.screen, unknown.lesson, unknown.reopened], [null, null, null, 0])
})

test('website navigation carries only bounded marketing labels and preserves analytics exclusions', () => {
  const entrance = new URLSearchParams('analytics=test&analytics=off&utm_medium=Social&utm_content=one&private=value&utm_campaign=user%40example.com')
  const landing = attribution('website', entrance, 'https://www.reddit.com/r/games/')
  const bestiary = websiteParams(entrance, landing)
  assert.deepEqual(Object.fromEntries(bestiary), { analytics: 'off', utm_source: 'reddit', utm_medium: 'social', utm_content: 'one' })
  const tags = attribution('website', bestiary, 'https://swarmolish.com/')
  const game = websiteParams(bestiary, tags)
  assert.deepEqual(attribution('website', game, 'https://swarmolish.com/bestiary/'), landing)
  assert.equal(attribution('website', new URLSearchParams(), 'https://swarmolish.com/').source, 'direct')
  assert.equal(attribution('itch', new URLSearchParams(), '').source, 'itch')
  assert.equal(attribution('website', new URLSearchParams('utm_source=Clip_a'), 'https://google.com').source, 'clip_a')
})

test('a same-tab Play event can be linked once, never on a reload or stale navigation', () => {
  const id = crypto.randomUUID()
  const data = new Map()
  const storage = { getItem: key => data.get(key) ?? null, removeItem: key => data.delete(key) }
  for (const [type, time, expected] of [['navigate', 1050, id], ['reload', 1050, ''], ['navigate', 61000, '']]) {
    data.set(playKey, '1000:' + id)
    assert.equal(takePlayClick(storage, type, time), expected)
    assert.equal(takePlayClick(storage, 'navigate', 1050), '')
  }
})
