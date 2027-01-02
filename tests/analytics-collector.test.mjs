import assert from 'node:assert/strict'
import test from 'node:test'
import { diagnostic, errorFilter } from '../src/analytics-errors.ts'
import { delivery } from '../src/analytics-delivery.ts'
import { gameOutbox } from '../src/analytics-outbox.ts'
import archive from '../worker/archive.ts'
import { deleteExpired, insertEvents } from '../worker/analytics.ts'
import { reportQuery } from '../scripts/analytics-query.ts'
import { database } from './analytics-database.mjs'

const website = 'https://swarmolish.com'
const endpoint = website + '/analytics/events'

test('only approved hosts can send batches to production and missing bindings disable collection', async () => {
  for (const origin of ['https://html-classic.itch.zone', 'https://html.itch.zone', website]) {
    const preflight = await archive.fetch(new Request(endpoint, { method: 'OPTIONS', headers: { origin } }), {})
    assert.equal(preflight.status, 204)
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin)
    const post = await archive.fetch(new Request(endpoint, { method: 'POST', headers: { origin } }), {})
    assert.equal(post.status, 403)
  }
  for (const origin of ['null', 'https://html.itch.zone.example.com', 'http://localhost:5173']) {
    const denied = await archive.fetch(new Request(endpoint, { method: 'OPTIONS', headers: { origin } }), {})
    assert.equal(denied.status, 403)
    assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null)
  }
  const preview = await archive.fetch(new Request('https://preview.workers.dev/analytics/config'), {})
  assert.equal(preview.status, 403)
  const config = await archive.fetch(new Request(website + '/analytics/config'), {})
  assert.deepEqual(await config.json(), { enabled: false, requireConsent: true })
  assert.equal(config.headers.get('Cache-Control'), 'no-store')
})

function collector(t, requestLimit) {
  const db = database(t)
  let requests = 0
  const env = {
    ANALYTICS_LIMIT: { limit: () => ({ success: ++requests <= requestLimit }) },
    ANALYTICS: {
      prepare(sql) {
        const query = db.prepare(sql)
        return {
          first: column => query.get()[column],
          bind: (...args) => ({ run: () => query.run(...args) }),
        }
      },
    },
  }
  return { db, env }
}

test('a reload delivers queued and unacknowledged lessons once under the original session', async t => {
  const { db, env } = collector(t, 10)
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const storage = {
    setItem(key, value) { this[key] = value },
    getItem(key) { return this[key] ?? null },
    removeItem(key) { delete this[key] },
  }
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else delete globalThis.sessionStorage
  })
  const context = {
    schema_version: 13, player_id: crypto.randomUUID(), session_id: crypto.randomUUID(),
    campaign_id: crypto.randomUUID(), platform: 'website', game_version: 'abc123456789',
    device: 'tablet', source: 'direct', collection_mode: 'explicit', is_test: false, is_debug: false,
  }
  const lesson = (event_seq, lesson) => ({
    ...context, event_id: crypto.randomUUID(), occurred_at: Date.now(), event_seq,
    event_type: 'lesson_completed', properties: { lesson },
  })
  const requests = []
  t.mock.method(globalThis, 'fetch', (url, init) => {
    const request = new Request(url, { ...init, headers: { origin: website, 'CF-Connecting-IP': '192.0.2.1' } })
    const response = archive.fetch(request, env)
    requests.push(response)
    return response
  })
  const before = delivery(gameOutbox(context))
  const zoom = lesson(56, 'zoom')
  const home = lesson(57, 'home')
  before.add(zoom)
  before.drain()
  before.add(home)
  const next = { ...context, session_id: crypto.randomUUID() }
  const after = delivery(gameOutbox(next))
  assert.equal(requests.length, 2)
  for (const response of await Promise.all(requests)) assert.equal(response.status, 204)
  assert.deepEqual(db.prepare('SELECT event_id, session_id, event_seq FROM player_events ORDER BY event_seq').all()
    .map(row => [row.event_id, row.session_id, row.event_seq]), [
    [zoom.event_id, context.session_id, 56], [home.event_id, context.session_id, 57],
  ])
  assert.deepEqual(gameOutbox(next).recovered, [])
  after.add({ ...lesson(1, 'draw'), session_id: next.session_id })
  assert.deepEqual(gameOutbox({ ...next, player_id: crypto.randomUUID() }).recovered, [])
  after.add({ ...lesson(2, 'erase'), session_id: next.session_id })
  after.stop()
  assert.deepEqual(gameOutbox(next).recovered, [])
  before.stop()
})

test('config chooses the analytics default from edge location without exposing it', async t => {
  const { env } = collector(t, 60)
  const headers = { 'CF-Connecting-IP': '192.0.2.1', 'CF-IPCountry': 'US' }
  async function check(cf, requireConsent) {
    const request = Object.assign(new Request(website + '/analytics/config', { headers }), { cf })
    const response = await archive.fetch(request, env)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.deepEqual(await response.json(), { enabled: true, requireConsent }, JSON.stringify(cf))
  }
  for (const country of ['FR', 'BG', 'NO', 'AX', 'RE', 'GB', 'GI', 'RS', 'MK', 'TR', 'CN', 'VN', 'XX', 'T1', null]) {
    await check({ country }, true)
  }
  for (const country of ['AU', 'JP', 'NZ']) await check({ country }, false)
  await check({ country: 'CA', regionCode: 'QC' }, true)
  await check({ country: 'CA' }, true)
  await check({ country: 'CA', regionCode: 'ON' }, false)
})

test('production requests validate the full batch before writing and respect privacy signals', async t => {
  const { db, env } = collector(t, 10)
  const headers = { origin: website, 'CF-Connecting-IP': '192.0.2.1' }
  const gpc = { ...headers, 'Sec-GPC': '1' }
  const config = async request => (await archive.fetch(request, env)).json()
  const url = website + '/analytics/config'
  assert.deepEqual(await config(new Request(url, { headers })), { enabled: true, requireConsent: true })
  const us = { cf: { country: 'US' } }
  assert.deepEqual(await config(Object.assign(new Request(url, { headers }), us)), { enabled: true, requireConsent: false })
  assert.deepEqual(await config(Object.assign(new Request(url, { headers: gpc }), us)), { enabled: false, requireConsent: true })

  const event = {
    schema_version: 1, event_id: crypto.randomUUID(), occurred_at: Date.now(), player_id: crypto.randomUUID(),
    session_id: crypto.randomUUID(), campaign_id: crypto.randomUUID(), platform: 'website', game_version: 'abc123456789',
    device: 'desktop', source: 'direct', event_type: 'game_opened', properties: { returning: false, imported: false },
  }
  const draw = { ...event, schema_version: 2, event_id: crypto.randomUUID(), event_type: 'army_drawn', properties: {} }
  const sound = { ...draw, schema_version: 3, collection_mode: 'explicit', event_id: crypto.randomUUID(),
    event_type: 'audio_changed', properties: { kind: 'music', percent: 0 } }
  const ambience = { ...sound, event_id: crypto.randomUUID(), properties: { kind: 'ambience', percent: 42 } }
  const music = { ...draw, schema_version: 3, collection_mode: 'automatic', event_id: crypto.randomUUID(),
    event_type: 'music_regenerated' }
  const post = async (headers, batch) => {
    const request = new Request(endpoint, { method: 'POST', headers, body: JSON.stringify(batch) })
    return (await archive.fetch(request, env)).status
  }
  assert.equal(await post(gpc, [event]), 403)
  assert.equal(await post(headers, [{ ...music, properties: { seed: 1 } }]), 400)
  assert.equal(await post(headers, [{ ...draw, schema_version: 3 }]), 400)
  assert.equal(await post(headers, [{ ...sound, collection_mode: 'unknown' }]), 400)
  assert.equal(await post(headers, [{ ...sound, schema_version: 2 }]), 400)
  assert.equal(await post(headers, [{ ...sound, properties: { kind: 'effects', percent: 101 } }]), 400)
  assert.equal(await post(headers, [event, { ...draw, properties: { note: 'unexpected' } }]), 400)
  assert.equal(await post({ ...headers, origin: 'https://html.itch.zone' }, [event]), 403)
  assert.equal(db.prepare('SELECT count(*) AS n FROM events').get().n, 0)
  assert.equal(await post(headers, [event, draw, sound, ambience, music]), 204)
  for (const change of [sound, ambience]) {
    assert.equal(db.prepare("SELECT properties FROM events WHERE event_id = ? AND event_type = 'audio_changed'")
      .get(change.event_id).properties, JSON.stringify(change.properties))
  }
  assert.equal(db.prepare("SELECT properties FROM events WHERE event_type = 'music_regenerated'").get().properties, '{}')
  const modes = db.prepare('SELECT collection_mode FROM events ORDER BY schema_version, collection_mode').all()
  assert.deepEqual(modes.map(row => row.collection_mode), ['unknown', 'unknown', 'automatic', 'explicit', 'explicit'])
  assert.equal(await post(headers, [event]), 429)
})

test('sequenced batches keep tests queryable but out of player events and openings', async t => {
  const { db, env } = collector(t, 60)
  const headers = { origin: website, 'CF-Connecting-IP': '192.0.2.1' }
  const post = batch => archive.fetch(new Request(endpoint, { method: 'POST', headers, body: JSON.stringify(batch) }), env)
  const legacy = {
    schema_version: 3, collection_mode: 'explicit', event_id: crypto.randomUUID(), occurred_at: Date.now(),
    player_id: crypto.randomUUID(), session_id: crypto.randomUUID(), campaign_id: crypto.randomUUID(),
    platform: 'website', game_version: 'abc123456789', device: 'desktop', source: 'kirill_test',
    event_type: 'game_opened', properties: { returning: false, imported: false },
  }
  const opening = { ...legacy, schema_version: 4, session_id: crypto.randomUUID(), event_id: crypto.randomUUID(),
    is_test: false, event_seq: 1, source: 'direct' }
  const testOpen = { ...opening, session_id: crypto.randomUUID(), event_id: crypto.randomUUID(), is_test: true }
  const pause = { ...opening, event_id: crypto.randomUUID(), event_seq: 3, event_type: 'game_paused', properties: { reason: 'menu' } }
  const legacyPause = { ...legacy, event_id: crypto.randomUUID(), event_type: 'game_paused', properties: {} }
  for (const invalid of [
    { ...pause, event_seq: 0 }, { ...pause, event_seq: 1.5 }, { ...pause, is_test: 1 },
    { ...pause, properties: {} }, { ...pause, properties: { reason: 'unbounded' } },
    { ...pause, event_type: 'quest_tracking_changed', properties: { quest: 'village', starred: 1 } },
    { ...pause, event_type: 'quest_completed', properties: { quest: 'unknown' } },
    { ...pause, schema_version: 6, is_debug: false, event_type: 'journal_tab_selected', properties: { tab: 'unknown' } },
    { ...legacyPause, properties: pause.properties }, { ...legacyPause, event_type: 'session_backgrounded' },
  ]) {
    assert.equal((await post([opening, invalid])).status, 400)
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 0)
  const batch = [legacy, legacyPause, testOpen, pause, opening]
  assert.equal((await post(batch)).status, 204)
  assert.equal((await post(batch)).status, 204)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 5)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM openings').get().n, 3)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM player_openings').get().n, 1)
  const rows = db.prepare('SELECT event_seq FROM player_events ORDER BY event_seq').all()
  assert.deepEqual(rows.map(row => row.event_seq), [1, 3])
  const journal = [
    ['lesson_completed', { lesson: 'village' }],
    ['lesson_completed', { lesson: 'closeUpgrades' }],
    ['menu_opened', { menu: 'journal' }],
    ['lesson_started', { lesson: 'openJournal' }],
    ['journal_tab_selected', { tab: 'bestiary' }],
    ['bestiary_category_selected', { category: 'materials' }],
    ['quest_tracking_changed', { quest: 'village', starred: true }],
    ['lesson_completed', { lesson: 'starQuest' }],
    ['lesson_skipped', { lesson: 'closeJournal' }],
    ['quest_completed', { quest: 'village' }],
  ]
  assert.equal((await post(journal.map(([event_type, properties], i) => ({
    ...opening, event_id: crypto.randomUUID(), event_seq: i + 4, event_type, properties,
  })))).status, 204)
  const tabs = ['upgrades', 'kingdom'].map(tab => ['journal_tab_selected', { tab }])
  assert.equal((await post(tabs.map(([event_type, properties], i) => ({
    ...opening, schema_version: 6, is_debug: false, event_id: crypto.randomUUID(), event_seq: i + 4 + journal.length, event_type, properties,
  })))).status, 204)
  const saved = db.prepare('SELECT event_type, properties FROM player_events WHERE event_seq >= 4 ORDER BY event_seq').all()
  assert.deepEqual(saved.map(r => [r.event_type, JSON.parse(r.properties)]), [...journal, ...tabs])
})

test('session insights validate and persist alongside older performance samples', async t => {
  const { db, env } = collector(t, 60)
  const headers = { origin: website, 'CF-Connecting-IP': '192.0.2.1' }
  const post = batch => archive.fetch(new Request(endpoint, { method: 'POST', headers, body: JSON.stringify(batch) }), env)
  const session = {
    schema_version: 5, collection_mode: 'explicit', occurred_at: Date.now(), is_test: false,
    player_id: crypto.randomUUID(), session_id: crypto.randomUUID(), campaign_id: crypto.randomUUID(),
    platform: 'website', game_version: 'abc123456789', device: 'desktop', source: 'direct',
  }
  const sample = { frames: 600, elapsedMs: 10000, fps: 60 }
  const insights = [
    ['performance_sample', { ...sample, slowFrames: 2, maxFrameMs: 120 }],
    ['session_activity', { focusedMs: 70000, interfaceMs: 69000, idleMs: 10000 }],
    ['lesson_timing', { lesson: 'starQuest', focusedMs: 70000, otherScreenMs: 56000, idleMs: 10000 }],
    ['session_snapshot', { screen: 'bestiary', lesson: 'none', owned: 1, points: 0, questTracked: true }],
    ['menu_closed', { menu: 'journal', focusedMs: 69000 }],
    ['quest_target_focused', { quest: 'village' }],
    ['settlement_progress', { site: 1, buildingsLeft: 2, buildingsTotal: 3, defendersLeft: 0 }],
    ['session_foregrounded', {}],
  ]
  const batch = insights.map(([event_type, properties], i) => ({
    ...session, event_id: crypto.randomUUID(), event_seq: i + 1, event_type, properties,
  }))
  const legacy = { ...batch[0], schema_version: 4, event_id: crypto.randomUUID(), session_id: crypto.randomUUID(), properties: sample }
  for (const invalid of [
    { ...legacy, schema_version: 5 }, { ...batch[0], schema_version: 4 }, { ...batch[1], schema_version: 4 },
    { ...batch[1], properties: { ...batch[1].properties, idleMs: -1 } },
    { ...batch[3], properties: { ...batch[3].properties, screen: 'unbounded' } },
    { ...batch[5], properties: { quest: 'unknown' } },
  ]) assert.equal((await post([legacy, invalid])).status, 400)
  assert.equal((await post([legacy, ...batch])).status, 204)
  const stored = db.prepare('SELECT event_type, properties FROM player_events ORDER BY schema_version, event_seq').all()
  assert.deepEqual(stored.map(r => [r.event_type, JSON.parse(r.properties)]), [['performance_sample', sample], ...insights])
})

test('Debug signals and later gameplay persist independently of test mode alongside v5 events', async t => {
  const { db, env } = collector(t, 60)
  const headers = { origin: website, 'CF-Connecting-IP': '192.0.2.1' }
  const post = batch => archive.fetch(new Request(endpoint, { method: 'POST', headers, body: JSON.stringify(batch) }), env)
  const legacy = {
    schema_version: 5, collection_mode: 'explicit', occurred_at: Date.now(), is_test: false,
    player_id: crypto.randomUUID(), session_id: crypto.randomUUID(), campaign_id: crypto.randomUUID(),
    platform: 'website', game_version: 'abc123456789', device: 'desktop', source: 'direct',
    event_type: 'army_drawn', properties: {}, event_id: crypto.randomUUID(), event_seq: 1,
  }
  const session_id = crypto.randomUUID()
  const actions = ['game_resumed', 'debug_opened', 'debug_collapsed', 'debug_expanded', 'debug_closed', 'army_drawn']
  const batch = actions.map((event_type, i) => ({
    ...legacy, schema_version: 6, session_id, event_id: crypto.randomUUID(), event_seq: i + 1, event_type, is_debug: i > 0,
  }))
  for (const invalid of [
    { ...legacy, event_type: 'debug_opened' }, { ...legacy, is_debug: false },
    { ...legacy, schema_version: 6 }, { ...batch[0], schema_version: 9999 },
    { ...batch[1], is_debug: 1 }, { ...batch[1], properties: { key: 'D' } },
  ]) assert.equal((await post([legacy, invalid])).status, 400)
  assert.equal(db.prepare('SELECT count(*) AS n FROM events').get().n, 0)
  assert.equal((await post([legacy, ...batch])).status, 204)
  const rows = db.prepare('SELECT event_type, is_test, is_debug FROM events ORDER BY schema_version, event_seq').all()
  assert.deepEqual(rows.map(row => [row.event_type, row.is_test, row.is_debug]),
    [['army_drawn', 0, 0], ...actions.map((action, i) => [action, 0, Number(i > 0)])])
  assert.deepEqual(db.prepare('SELECT event_id FROM player_events').all().map(row => row.event_id), [legacy.event_id])
})

test('only legacy events expire while deduplication and daily quotas apply to all versions', t => {
  const db = database(t)
  assert.equal(db.prepare('SELECT daily_limit FROM analytics_control').get().daily_limit, 100000)
  db.exec('UPDATE analytics_control SET daily_limit = 2')
  const insert = db.prepare(insertEvents)
  function write(day, version, ...ids) {
    const time = day * 86_400_000
    insert.run(time, JSON.stringify(ids.map(event_id => ({
      schema_version: version, event_id, occurred_at: time - 10, player_id: 'p', session_id: 's',
      collection_mode: version === 3 ? 'automatic' : undefined,
      campaign_id: 'c', platform: 'website', game_version: 'abc123456789', device: 'desktop',
      source: 'direct', event_type: 'game_opened', properties: { returning: false, imported: true },
    }))))
  }
  const counters = db.prepare('SELECT today, retained, (SELECT count(*) FROM events) AS stored FROM analytics_control')
  write(1, 1, 'a', 'a')
  write(1, 1, 'a')
  assert.deepEqual({ ...counters.get() }, { today: 1, retained: 1, stored: 1 })
  assert.equal(db.prepare('SELECT imported FROM openings').get().imported, 1)
  assert.throws(() => write(1, 2, 'b', 'c'), /analytics_quota/)
  assert.deepEqual({ ...counters.get() }, { today: 1, retained: 1, stored: 1 })
  write(1, 2, 'b')
  write(2, 1, 'c')
  write(2, 3, 'd')
  assert.deepEqual({ ...counters.get() }, { today: 2, retained: 4, stored: 4 })
  db.prepare(deleteExpired).run(2 * 86_400_000)
  assert.deepEqual(db.prepare('SELECT event_id FROM events ORDER BY event_id').all().map(row => row.event_id), ['b', 'c', 'd'])
  db.prepare(deleteExpired).run(400 * 86_400_000)
  assert.deepEqual(db.prepare('SELECT event_id FROM events ORDER BY event_id').all().map(row => row.event_id), ['b', 'd'])
  assert.deepEqual({ ...counters.get() }, { today: 2, retained: 2, stored: 2 })
  db.exec('UPDATE analytics_control SET enabled = 0')
  assert.throws(() => write(3, 2, 'e'), /analytics_disabled/)
  assert.deepEqual({ ...counters.get() }, { today: 2, retained: 2, stored: 2 })
})

test('playtest reports combine v7 and v8 openings with v9 kingdom actions while the collector enforces each version', async t => {
  const { db, env } = collector(t, 30)
  const headers = { origin: website, 'CF-Connecting-IP': '192.0.2.1' }
  const post = batch => archive.fetch(new Request(endpoint, { method: 'POST', headers, body: JSON.stringify(batch) }), env)
  const base = {
    schema_version: 9, collection_mode: 'explicit', occurred_at: Date.now(), is_test: false, is_debug: false,
    player_id: crypto.randomUUID(), session_id: crypto.randomUUID(), campaign_id: crypto.randomUUID(),
    platform: 'website', game_version: 'abc123456789', device: 'desktop', source: 'reddit',
  }
  const town = { kind: 'raise', site: 0, faction: 'demons', level: 8, cost: 3, balance: 12 }
  const batch = [
    ['game_opened', { returning: false, imported: false, campaign: 'jan', medium: 'social', content: 'post_3' }],
    ['control_used', { method: 'touch' }], ['control_used', { method: 'keyboard' }],
    ['tool_selected', { tool: 'unit:18792', via: 'keyboard' }],
    ['action_totals', { counts: { 'upgrade:funds': 3, 'wizard:requested': 2, 'spell:range': 7 } }],
    ['tool_selected', { tool: 'moveWizard', via: 'hotbar' }],
    ['wizard_order', { outcome: 'accepted' }],
    ['brush_totals', { attempts: 4, durationMs: 1800, summoned: 10, empty: 2, range: 1, cap: 2, cooldown: 0 }],
    ['combat_totals', { counts: { 'damage:Imp': 7, 'kills:Imp': 1, 'killed:Peasant': 1 } }],
    ['upgrade_purchased', { reward: 'fireball', kind: 'spell', cost: 1, balance: 0 }],
    ['session_snapshot', { screen: 'battle', owned: 1, points: 0, questTracked: false, lesson: 'none', lastAction: 'draw' }],
    ['upgrade_purchased', { reward: 'wideBrushIII', kind: 'ability', cost: 10, balance: 12 }],
    ['upgrade_purchased', { reward: 'armageddon.volley.1', kind: 'training', cost: 12, balance: 0 }],
    ['brush_width_changed', { rows: 15 }],
    ['armageddon_mode_changed', { impacts: 3 }],
    ['spell_cast', { spell: 'armageddon' }],
    ['armageddon_cast', { impacts: 3 }],
    ['settlement_captured', { kind: 'City', site: 18, difficulty: 62, points: 16, balance: 16 }],
    ['upgrade_purchased', { reward: 'raiseSettlement', kind: 'ability', cost: 1, balance: 15 }],
    ['settlement_focused', { site: 0 }],
    ['kingdom_action', town],
    ['kingdom_action', { ...town, kind: 'found', site: 18, level: 1, cost: 1, balance: 11 }],
    ['kingdom_action', { ...town, kind: 'convert', faction: 'humans', cost: 0, balance: 11 }],
    ['kingdom_action', { ...town, kind: 'teleport', faction: 'humans', cost: 0, balance: 11 }],
    ['conquest_faction_changed', { faction: 'humans' }],
    ['conquest_faction_changed', { faction: 'off' }],
    ['kingdom_action', { ...town, kind: 'capital', cost: 0 }],
    ['kingdom_action', { ...town, kind: 'ally', faction: 'humans', cost: 0 }],
    ['kingdom_action', { ...town, kind: 'autoFound', site: 23, level: 32, cost: 0 }],
    ['kingdom_action', { ...town, kind: 'secondLife', cost: 0 }],
  ].map(([event_type, properties], i) => ({ ...base, event_type, properties, event_seq: i + 1, event_id: crypto.randomUUID() }))
  batch[0].schema_version = 8
  const legacy = { ...batch[0], schema_version: 7, session_id: crypto.randomUUID(), event_id: crypto.randomUUID(),
    properties: { ...batch[0].properties, faction: 'demons' } }
  for (const invalid of [
    { ...batch[0], schema_version: 7 }, { ...legacy, schema_version: 8 },
    { ...batch[0], properties: { ...batch[0].properties, content: 'https://other.invalid/private' } },
    { ...batch[3], schema_version: 6 }, { ...batch[8], schema_version: 6 },
    { ...batch[4], properties: { counts: { 'spell:range': 0 } } },
    { ...batch[4], properties: { counts: { 'unsupported:reason': 1 } } },
    { ...batch.find(event => event.event_type === 'wizard_order'), properties: { outcome: 'accepted', x: 100, y: 200 } },
    { ...batch.at(-1), schema_version: 7 }, { ...batch.at(-1), schema_version: 8 },
    { ...batch.at(-1), properties: { ...town, level: 0 } },
    { ...batch.at(-1), properties: { ...town, kind: 'unknown' } },
    { ...batch.at(-1), properties: { ...town, faction: 'unknown' } },
    { ...batch.at(-1), event_type: 'conquest_faction_changed', properties: { faction: 'unknown' } },
    { ...batch[0], event_type: 'brush_width_changed', properties: { rows: 4 } },
    { ...batch[0], event_type: 'armageddon_mode_changed', properties: { impacts: '3' } },
    { ...batch[0], event_type: 'armageddon_cast', properties: { impacts: 2 } },
  ]) assert.equal((await post([batch[1], invalid])).status, 400)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 0)
  assert.equal((await post([legacy, ...batch.slice(0, 10)])).status, 204)
  assert.equal((await post(batch.slice(10))).status, 204)
  const report = name => db.prepare(reportQuery([name]).sql).all()
  const [session] = report('sessions')
  assert.deepEqual([session.opens, session.touch_sessions, session.keyboard_sessions, session.mouse_sessions], [2, 1, 1, 0])
  const rows = report('gameplay')
  assert.equal(rows.find(r => r.kind === 'unit:18792').via, 'keyboard')
  assert.equal(rows.find(r => r.kind === 'moveWizard').via, 'hotbar')
  assert.equal(rows.find(r => r.event_type === 'wizard_order').kind, 'accepted')
  assert.equal(rows.find(r => r.kind === 'spell:range').occurrences, 7)
  const brush = rows.find(r => r.event_type === 'brush_totals')
  assert.deepEqual([brush.strokes, brush.avg_stroke_ms, brush.troops_per_stroke, brush.empty_strokes], [4, 450, 2.5, 2])
  assert.equal(rows.find(r => r.kind === 'spell').avg_balance_after_purchase, 0)
  assert.equal(rows.find(r => r.kind === 'City').points_earned, 16)
  assert.equal(rows.find(r => r.reward === 'raiseSettlement').points_spent, 1)
  const raise = rows.find(r => r.kind === 'raise')
  assert.deepEqual([raise.town_faction, raise.town_level, raise.points_spent, raise.avg_balance_after_kingdom_action],
    ['demons', 8, 3, 12])
  assert.equal(rows.find(r => r.kind === 'teleport').points_spent, 0)
  assert.equal(rows.find(r => r.kind === 'ally').town_faction, 'humans')
  assert.equal(rows.find(r => r.kind === 'autoFound').town_level, 32)
  assert.equal(rows.find(r => r.kind === 'secondLife').town_level, 8)
  assert.deepEqual(rows.filter(r => r.event_type === 'conquest_faction_changed').map(r => r.town_faction).sort(), ['humans', 'off'])
  assert.equal(rows.find(r => r.reward === 'armageddon.volley.1').actions, 1)
  assert.equal(rows.find(r => r.event_type === 'brush_width_changed').kind, 15)
  assert.equal(rows.find(r => r.event_type === 'armageddon_mode_changed').kind, 3)
  assert.equal(rows.find(r => r.event_type === 'armageddon_cast').kind, 3)
  assert.equal(rows.find(r => r.event_type === 'spell_cast').actions, 1)
  assert.equal(report('combat').find(r => r.counter === 'damage:Imp').total, 7)
  assert.equal(report('acquisition')[0].content, 'post_3')
})

test('v9 campaign victories survive retries and keep the player choice separate', async t => {
  const { db, env } = collector(t, 12)
  const headers = { origin: website, 'CF-Connecting-IP': '192.0.2.1' }
  const post = events => archive.fetch(new Request(endpoint, { method: 'POST', headers, body: JSON.stringify(events) }), env)
  const base = {
    schema_version: 9, collection_mode: 'automatic', occurred_at: Date.now(), is_test: false, is_debug: false,
    player_id: crypto.randomUUID(), session_id: crypto.randomUUID(), campaign_id: crypto.randomUUID(),
    platform: 'website', game_version: 'abc123456789', device: 'desktop', source: 'direct',
  }
  const batch = [
    ['game_opened', { returning: true, imported: false, campaign: '', medium: '', content: '' }],
    ['campaign_completed', { settlements: 83 }],
    ['game_paused', { reason: 'victory' }],
    ['session_snapshot', { screen: 'victory', owned: 83, points: 2, questTracked: false, lesson: 'none', lastAction: 'draw' }],
    ['campaign_continued', {}],
  ].map(([event_type, properties], i) => ({ ...base, event_type, properties, event_seq: i + 1, event_id: crypto.randomUUID() }))
  const reset = { ...batch.at(-1), event_type: 'campaign_reset', properties: { reason: 'victory' } }
  for (const event of [...batch.slice(1), reset]) assert.equal((await post([{ ...event, schema_version: 8 }])).status, 400)
  assert.equal((await post([{ ...batch[1], properties: { settlements: 0 } }])).status, 400)
  assert.equal((await post(batch)).status, 204)
  assert.equal((await post(batch)).status, 204)
  const next = { campaign_id: crypto.randomUUID(), session_id: crypto.randomUUID() }
  const restart = [...batch.slice(0, -1), reset].map(event => ({ ...event, ...next, event_id: crypto.randomUUID() }))
  assert.equal((await post(restart)).status, 204)
  const rows = db.prepare(reportQuery(['gameplay']).sql).all()
  const win = rows.find(row => row.event_type === 'campaign_completed')
  assert.deepEqual([win.players, win.actions, win.avg_settlements_at_victory], [1, 2, 83])
  assert.equal(rows.find(row => row.event_type === 'campaign_continued').actions, 1)
  assert.equal(rows.find(row => row.event_type === 'campaign_reset').kind, 'victory')
})

test('v10 tracks chapter and optional missions by known ID while v9 only accepts the village', async t => {
  const { db, env } = collector(t, 5)
  const headers = { origin: website, 'CF-Connecting-IP': '192.0.2.1' }
  const post = events => archive.fetch(new Request(endpoint, { method: 'POST', headers, body: JSON.stringify(events) }), env)
  const base = {
    schema_version: 10, collection_mode: 'explicit', occurred_at: Date.now(), is_test: false, is_debug: false,
    player_id: crypto.randomUUID(), session_id: crypto.randomUUID(), campaign_id: crypto.randomUUID(),
    platform: 'website', game_version: 'abc123456789', device: 'desktop', source: 'direct',
  }
  const batch = [
    ['game_opened', { returning: true, imported: false, campaign: '', medium: '', content: '' }],
    ['quest_tracking_changed', { quest: 'castle', starred: true }],
    ['quest_target_focused', { quest: 'castle' }],
    ['quest_completed', { quest: 'castle', points: 1, balance: 12 }],
    ['quest_completed', { quest: 'domination', points: 0, balance: 12 }],
  ].map(([event_type, properties], i) => ({ ...base, event_type, properties, event_seq: i + 1, event_id: crypto.randomUUID() }))
  assert.equal((await post([{ ...batch[2], schema_version: 9 }])).status, 400)
  for (const change of [{ quest: 'unknown' }, { points: -1 }, { balance: null }]) {
    assert.equal((await post([{ ...batch[3], properties: { ...batch[3].properties, ...change } }])).status, 400)
  }
  assert.equal((await post(batch)).status, 204)
  const quests = db.prepare(reportQuery(['gameplay']).sql).all().filter(r => r.event_type === 'quest_completed')
  assert.deepEqual(quests.map(r => [r.kind, r.points_earned, r.avg_balance_after_quest]).sort(),
    [['castle', 1, 12], ['domination', 0, 12]])
})

test('v11 groups diagnostics and stores only validated script positions from the game build', async t => {
  const { db, env } = collector(t, 12)
  const headers = { origin: website, 'CF-Connecting-IP': '192.0.2.1' }
  const base = {
    schema_version: 11, collection_mode: 'explicit', occurred_at: Date.now(), is_test: false, is_debug: false,
    player_id: crypto.randomUUID(), session_id: crypto.randomUUID(), campaign_id: crypto.randomUUID(),
    platform: 'website', game_version: 'abc123456789', device: 'desktop', source: 'direct',
    event_type: 'game_error', event_id: crypto.randomUUID(), event_seq: 1,
  }
  const assets = website + '/assets/'
  const cause = new TypeError('private user input')
  cause.stack = [
    'TypeError: private user input',
    '    at mount (' + assets + 'index-Az34_n01.js:43:20)',
    'start@' + assets + 'battle-runtime-x2DDj1_4.js:2:134',
    '    at https://other.example/assets/index-Az34_n01.js:12:34',
    '    at ' + assets + 'index-Az34_n01.js?private=1:4:5',
    '    at ' + assets + 'private/file-ABCD1234.js:1:2',
  ].join('\n')
  const error = new Error('private load failure', { cause })
  const properties = diagnostic('load', 'startup', error, assets, 'Android Chrome/145.0')
  const frames = [{ file: 'index-Az34_n01.js', line: 43, column: 20 }, { file: 'battle-runtime-x2DDj1_4.js', line: 2, column: 134 }]
  assert.deepEqual(properties, {
    kind: 'load', stage: 'startup', exception: 'TypeError', browser: 'Chrome', os: 'Android', lastAction: 'none', frames,
  })
  const first = errorFilter()
  assert.equal(first(properties), true)
  assert.equal(first({ ...properties, frames: frames.slice(0, 1) }), false)
  assert.equal(first({ ...properties, stage: 'play' }), true)
  const post = event => archive.fetch(new Request(endpoint, { method: 'POST', headers, body: JSON.stringify([event]) }), env)
  for (const change of [{ message: 'private' }, { exception: 'Email' }, { browser: 'Chrome/145.0' },
    { frames: Array(6).fill(frames[0]) }, { frames: [{ ...frames[0], file: assets + frames[0].file }] },
    { frames: [{ ...frames[0], line: -1 }] }, { frames: [{ ...frames[0], stack: 'private' }] }]) {
    assert.equal((await post({ ...base, properties: { ...properties, ...change } })).status, 400)
  }
  assert.equal((await post({ ...base, schema_version: 10, properties })).status, 400)
  assert.equal((await post({ ...base, properties })).status, 204)
  assert.deepEqual(JSON.parse(db.prepare('SELECT properties FROM player_events').get().properties), properties)
})

test('v12 records player colors, upgrade goals, Bestiary links and Kingdom dialogs and keeps overview pauses historical', async t => {
  const { db, env } = collector(t, 17)
  const headers = { origin: website, 'CF-Connecting-IP': '192.0.2.1' }
  const post = events => archive.fetch(new Request(endpoint, { method: 'POST', headers, body: JSON.stringify(events) }), env)
  const base = {
    schema_version: 12, collection_mode: 'explicit', occurred_at: Date.now(), is_test: false, is_debug: false,
    player_id: crypto.randomUUID(), session_id: crypto.randomUUID(), campaign_id: crypto.randomUUID(),
    platform: 'website', game_version: 'abc123456789', device: 'desktop', source: 'direct',
  }
  const batch = [
    ['game_opened', { returning: true, imported: false, campaign: '', medium: '', content: '' }],
    ['tool_selected', { tool: 'raiseSettlement', via: 'journal' }],
    ['game_paused', { reason: 'menu' }],
    ['menu_opened', { menu: 'kingdomCast' }],
    ['session_snapshot', { screen: 'kingdomCast', lesson: 'none', owned: 1, points: 2, questTracked: false, lastAction: 'menu_opened' }],
    ['menu_closed', { menu: 'kingdomCast', focusedMs: 1250 }],
    ['player_color_changed', { color: 'mint' }],
    ['upgrade_goal_changed', { reward: 'unit-32273', starred: true }],
    ['upgrade_goal_focused', { reward: 'unit-32273' }],
    ['combat_totals', { counts: { 'freehand:iceWall': 1, 'freehand:tornado': 2 } }],
    ['bestiary_navigation', { via: 'link', destination: 'basics' }],
    ['bestiary_navigation', { via: 'back', destination: 'handbook' }],
    ['upgrade_goal_changed', { reward: 'unit-32273', starred: false }],
  ].map(([event_type, properties], i) => ({ ...base, event_type, properties, event_seq: i + 1, event_id: crypto.randomUUID() }))
  const paused = { ...batch[2], event_id: crypto.randomUUID(), event_seq: batch.length + 1, properties: { reason: 'overview' } }
  assert.equal((await post([{ ...batch[6], properties: { color: '#123456' } }])).status, 400)
  for (const properties of [{ via: 'tab', destination: 'basics' }, { via: 'link', destination: 'unbounded' }]) {
    assert.equal((await post([{ ...batch[0], event_type: 'bestiary_navigation', properties }])).status, 400)
  }
  assert.equal((await post([{ ...batch.at(-1), properties: { reward: 'unit-32273', starred: 1 } }])).status, 400)
  assert.equal((await post([paused])).status, 400)
  for (const event of [batch[1], ...batch.slice(3)]) assert.equal((await post([{ ...event, schema_version: 11 }])).status, 400)
  assert.equal((await post([...batch, { ...paused, schema_version: 11 }])).status, 204)
  assert.equal(db.prepare(reportQuery(['combat']).sql).all().find(r => r.counter === 'freehand:tornado').total, 2)
  const rows = db.prepare(reportQuery(['gameplay']).sql).all()
  assert.equal(rows.find(r => r.kind === 'raiseSettlement').via, 'journal')
  assert.equal(rows.find(r => r.event_type === 'player_color_changed').kind, 'mint')
  assert.equal(rows.find(r => r.event_type === 'upgrade_goal_focused').reward, 'unit-32273')
  assert.deepEqual(rows.filter(r => r.event_type === 'bestiary_navigation').map(r => [r.via, r.kind]).sort(),
    [['back', 'handbook'], ['link', 'basics']])
  assert.deepEqual(rows.filter(r => r.event_type === 'upgrade_goal_changed').map(r => r.starred).sort(), [0, 1])
  assert.equal(rows.find(r => r.kind === 'kingdomCast' && r.event_type === 'menu_closed').avg_menu_focused_seconds, 1.3)
  assert.equal(rows.some(r => r.event_type === 'kingdom_action'), false)
})

test('graphics retries reach health reports separately from unexpected game errors', async t => {
  const { db, env } = collector(t, 6)
  const post = events => archive.fetch(new Request(endpoint, { method: 'POST',
    headers: { origin: website, 'CF-Connecting-IP': '192.0.2.1' }, body: JSON.stringify(events) }), env)
  const base = {
    schema_version: 13, collection_mode: 'explicit', occurred_at: Date.now(), is_test: false, is_debug: false,
    player_id: crypto.randomUUID(), session_id: crypto.randomUUID(), campaign_id: crypto.randomUUID(),
    platform: 'website', game_version: 'abc123456789', device: 'desktop', source: 'direct', event_type: 'graphics_startup',
  }
  const outcomes = [['webgl2', 'failed'], ['canvas2d', 'retry_failed'], ['canvas2d', 'recovered']]
  const batch = outcomes.map(([code, outcome], i) => ({
    ...base, event_seq: i + 1, event_id: crypto.randomUUID(), properties: { code, outcome },
  }))
  for (const change of [{ code: 'unknown' }, { outcome: 'unknown' }, { message: 'private' }]) {
    assert.equal((await post([{ ...batch[0], properties: { ...batch[0].properties, ...change } }])).status, 400)
  }
  assert.equal((await post(batch)).status, 204)
  const rows = db.prepare(reportQuery(['health']).sql).all()
  assert.deepEqual(rows.map(r => [r.graphics_code, r.graphics_outcome]).sort(), outcomes.sort())
  assert.ok(rows.every(r => r.error_kind === null && r.samples === 1))
})

test('v13 links permitted website clicks to openings without adding website views to game sessions', async t => {
  const { db, env } = collector(t, 12)
  const post = events => archive.fetch(new Request(endpoint, { method: 'POST',
    headers: { origin: website, 'CF-Connecting-IP': '192.0.2.1' }, body: JSON.stringify(events) }), env)
  const marketing = { medium: 'social', campaign: 'jan', content: 'post_3' }
  const view = {
    schema_version: 13, collection_mode: 'explicit', occurred_at: Date.now(), is_test: false, is_debug: false,
    player_id: crypto.randomUUID(), session_id: crypto.randomUUID(), campaign_id: crypto.randomUUID(),
    platform: 'website', game_version: 'abc123456789', device: 'desktop', source: 'reddit',
    event_type: 'site_view', event_id: crypto.randomUUID(), event_seq: 1, properties: { page: 'bestiary', ...marketing },
  }
  const click = { ...view, event_type: 'site_play', event_id: crypto.randomUUID(), event_seq: 2, properties: { page: 'bestiary' } }
  const game = { ...view, event_type: 'game_opened', event_id: crypto.randomUUID(), session_id: crypto.randomUUID(),
    campaign_id: crypto.randomUUID(), properties: { returning: true, imported: false, ...marketing, playClick: click.event_id } }
  for (const change of [{ schema_version: 12 }, { platform: 'itch' }, { properties: { page: '/private' } }]) {
    assert.equal((await post([view, { ...click, ...change }])).status, 400)
  }
  assert.equal((await post([{ ...game, properties: { ...game.properties, playClick: 'untrusted' } }])).status, 400)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 0)
  assert.equal((await post([view, click])).status, 204)
  assert.equal((await post([game])).status, 204)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM player_events').get().n, 3)
  assert.equal(db.prepare('SELECT session_id FROM player_openings').get().session_id, game.session_id)
  for (const report of ['audit', 'delivery']) assert.equal(db.prepare(reportQuery([report]).sql).get().sessions, 1)
})
