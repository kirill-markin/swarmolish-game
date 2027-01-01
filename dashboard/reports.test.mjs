import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { reportQuery as cliQuery } from '../scripts/analytics-query.ts'
import { sections } from './ui/catalog.ts'
import { database } from '../tests/analytics-database.mjs'

const ssr = fileURLToPath(new URL('./reports.ts', import.meta.url))
const bundle = await build({ configFile: false, logLevel: 'silent', build: { ssr, write: false } })
const { reportQuery } = await import('data:text/javascript;base64,' + Buffer.from(bundle.output[0].code).toString('base64'))

test('dashboard runs each checked-in report and separates whole QA sessions including late Debug markers', t => {
  const db = database(t)
  const insert = db.prepare(`INSERT INTO events
    (event_id, occurred_at, received_at, schema_version, player_id, session_id, campaign_id,
     platform, game_version, device, source, event_type, properties, collection_mode, event_seq)
    VALUES (?, ?, ?, 7, 'player', ?, 'campaign', 'website', 'build', 'desktop', ?, ?, ?, 'automatic', ?)`)
  function visit(session, start, source) {
    let seq = 0
    return (event, properties, offset) => {
      const ms = Date.parse(start) + offset
      insert.run(session + ++seq, ms, ms, session, source, event, JSON.stringify(properties), seq)
    }
  }
  function report(name, query) {
    const { sql, params } = reportQuery(name, new URLSearchParams(query))
    return db.prepare(sql).all(...params)
  }
  const fresh = { returning: false, imported: false }
  const debug = visit('debug', '2025-01-01T23:59:59Z', 'dev')
  debug('game_opened', fresh, 0)
  debug('play_time', { activeMs: 200 }, 500)
  debug('debug_opened', {}, 2000)
  const start = visit('start', '2025-01-01T23:59:59Z', 'normal')
  start('game_opened', fresh, 0)
  start('play_time', { activeMs: 400 }, 500)
  start('settlement_attempt_started', { site: 1 }, 600)
  start('army_drawn', {}, 1500)
  start('game_error', { kind: 'runtime' }, 2000)
  const later = visit('later', '2025-01-02T03:00:00Z', 'return')
  later('game_opened', fresh, 0)
  later('play_time', { activeMs: 100 }, 100)
  later('settlement_attempt_ended', { site: 1, outcome: 'victory' }, 200)
  later('settlement_captured', { site: 1 }, 300)

  const first = 'from=2025-01-01&to=2025-01-01'
  const second = 'from=2025-01-02'
  const reports = Object.values(sections).flat().filter(report => report.id !== 'traffic')
  const files = readdirSync(new URL('../reports/', import.meta.url)).filter(file => file.endsWith('.sql'))
  assert.deepEqual(reports.map(report => report.id + '.sql').sort(), files.sort())
  for (const { id: name, metrics, group } of reports) {
    const { sql, params } = cliQuery([name])
    const statement = db.prepare(sql)
    const columns = statement.columns().map(column => column.name)
    for (const field of [...metrics, ...(group ? [group] : [])]) assert.ok(columns.includes(field), name + '.' + field)
    assert.deepEqual(report(name, ''), statement.all(...params), name)
    const range = name === 'engagement' ? 'to=2025-01-01' : first
    report(name, range)
    if (name !== 'audit') report(name, range + '&audience=qa')
  }
  assert.deepEqual(report('sessions', first).map(row => row.source), ['normal'])
  assert.deepEqual(report('sessions', first + '&audience=qa').map(row => row.source), ['dev'])
  assert.deepEqual(report('audit', first).map(row => [row.traffic, row.sessions]), [['players', 1], ['qa', 1]])
  assert.equal(report('health', first)[0].samples, 1)
  assert.equal(report('delivery', first)[0].missing_numbers, 0)
  assert.equal(report('attempts', first)[0].victories, 1)
  assert.equal(report('activation', first)[0].captured_settlement, 1)
  assert.equal(report('drop-off', first)[0].played_again, 1)
  assert.equal(report('retention', first + '&day=14&page=1').find(row => row.day_number === 1).retained, 1)
  assert.equal(report('acquisition', first)[0].d1_retained, 1)
  assert.equal(report('engagement', 'to=2025-01-01')[0].active_sessions, 1)
  assert.equal(report('engagement', 'to=2025-01-01&audience=qa')[0].avg_active_seconds, 0.2)
  for (const name of ['activation', 'onboarding', 'first-five', 'lessons', 'retention', 'acquisition', 'attempts']) {
    assert.deepEqual(report(name, second), [], name)
  }
})

test('dashboard rejects arbitrary reports and unsupported, ambiguous or malformed filters', () => {
  for (const [name, query] of [
    ['constructor', ''], ['../sessions', ''], ['sessions', 'sql=SELECT+1'], ['sessions', 'day=1'],
    ['sessions', 'audience=all'], ['sessions', 'audience=players&audience=qa'], ['audit', 'audience=players'],
    ['retention', 'day=1.5'], ['retention', 'page=9007199254740991'], ['sessions', 'from=2025-02-29'],
    ['sessions', 'from=2025-02-01&to=2025-01-01'], ['engagement', 'from=2025-01-01'],
  ]) assert.throws(() => reportQuery(name, new URLSearchParams(query)), RangeError)
})
