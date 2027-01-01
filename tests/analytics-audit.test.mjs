import assert from 'node:assert/strict'
import test from 'node:test'
import { reportQuery } from '../scripts/analytics-query.ts'
import { database } from './analytics-database.mjs'

test('audit separates QA, incomplete evidence and contradictions across reloads', t => {
  const db = database(t)
  const insert = db.prepare(`INSERT INTO events
    (event_id, occurred_at, received_at, schema_version, player_id, session_id, campaign_id,
     platform, game_version, device, source, event_type, properties, event_seq, is_debug)
    VALUES (?, ?, ?, ?, 'a', ?, 'campaign', 'website', 'source', 'desktop', 'demo', ?, ?, ?, ?)`)
  let id = 0
  function event(session, seq, type, data) {
    const time = session * 100 + seq
    insert.run(String(++id), time, id, seq === null ? 3 : 6, String(session), type,
      JSON.stringify(data), seq, Number(type === 'debug_opened'))
  }
  const audit = () => db.prepare(reportQuery(['audit']).sql).all()
  event(1, null, 'game_opened', {})
  event(2, 2, 'settlement_attempt_started', { site: 1 })
  event(2, 1, 'game_opened', {})
  event(3, 1, 'game_opened', {})
  event(3, 2, 'settlement_progress', { site: 1, buildingsLeft: 1, buildingsTotal: 2 })
  event(3, 3, 'session_activity', { focusedMs: 200, idleMs: 180, interfaceMs: 100 })
  event(4, 1, 'game_opened', {})
  event(4, 2, 'settlement_attempt_ended', { site: 1 })
  event(4, 3, 'debug_opened', {})
  const [players, qa] = audit()
  assert.deepEqual([players.traffic, players.sessions, players.sequenced_sessions], ['players', 3, 2])
  assert.deepEqual([qa.traffic, qa.sessions, qa.events, qa.warning_battle_without_start], ['qa', 1, 3, 1])
  assert.equal(qa.violation_test_leak, 0)
  for (const [key, count] of Object.entries(players)) {
    if (/^(warning|violation)_/.test(key)) assert.equal(count, 0, key)
  }

  event(5, 3, 'settlement_progress', { site: 2, buildingsLeft: 1, buildingsTotal: 2 })
  event(5, 4, 'settlement_progress', { site: 2, buildingsLeft: 1, buildingsTotal: 2 })
  const [partial] = audit()
  assert.deepEqual([partial.warning_sequence_gap, partial.warning_missing_open, partial.warning_battle_without_start], [1, 1, 1])
  event(5, 1, 'game_opened', {})
  event(5, 2, 'settlement_attempt_started', { site: 2 })
  assert.deepEqual({ ...audit()[0] }, { ...players, events: players.events + 4, sessions: 4, sequenced_sessions: 3 })

  event(6, 1, 'game_opened', {})
  event(6, 2, 'game_opened', {})
  event(6, 2, 'session_activity', { focusedMs: 100, idleMs: 120, interfaceMs: 0 })
  event(4, 4, 'game_ready', {})
  db.exec('DROP VIEW player_events; CREATE VIEW player_events AS SELECT * FROM events WHERE is_debug = 0')
  const [invalid, leaked] = audit()
  assert.equal(invalid.violation_repeated_open, 1)
  assert.equal(invalid.violation_open_order, 1)
  assert.equal(invalid.violation_repeated_sequence, 1)
  assert.equal(invalid.violation_invalid_totals, 1)
  assert.equal(leaked.violation_test_leak, 1)
  assert.equal(leaked.violation_debug_flag, 1)
})
