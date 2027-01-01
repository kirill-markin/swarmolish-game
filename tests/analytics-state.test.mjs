import assert from 'node:assert/strict'
import test from 'node:test'
import { sampleState } from '../src/analytics-state.ts'

test('last state counts live targets in active battles without reporting peaceful or captured sites', () => {
  const events = []
  const emit = (...args) => events.push(args)
  const frame = { wartime: true, hp: [20, 0, 10], guards: [{ hp: 0 }, { hp: 7 }] }
  const state = {
    site: 0, frame: { ...frame, district: 1, neighbors: [
      { id: 2, frame: { ...frame, wartime: false } }, { id: 3, frame }, { id: 4, frame },
    ] },
    owned: new Map([[3, {}]]), points: 2, questTracked: true, lesson: 'starQuest', overview: true,
  }
  sampleState(() => state, 'bestiary', false, emit)
  assert.deepEqual(events, [
    ['session_snapshot', { screen: 'bestiary', lesson: 'starQuest', owned: 1, points: 2, questTracked: true, lastAction: 'none' }],
    ['settlement_progress', { site: 1, buildingsLeft: 2, buildingsTotal: 3, defendersLeft: 1 }],
    ['settlement_progress', { site: 4, buildingsLeft: 2, buildingsTotal: 3, defendersLeft: 1 }],
  ])
  for (const hidden of [{ background: true }, { neighbors: [] }]) {
    sampleState(() => ({ ...state, frame: { ...frame, ...hidden } }), undefined, true, emit)
    assert.equal(events.at(-1)[1].screen, 'overview')
  }
  state.frame = { ...frame, hp: [], wartime: false, awaitingRaid: true }
  sampleState(() => state, undefined, false, emit)
  assert.equal(events.at(-1)[1].screen, 'overview')
  sampleState(() => ({ ...state, victory: true }), undefined, false, emit)
  assert.equal(events.at(-1)[1].screen, 'victory')
  state.frame.awaitingRaid = false
  sampleState(() => state, undefined, false, emit)
  assert.deepEqual(events.at(-1), ['settlement_progress', { site: 0, buildingsLeft: 0, buildingsTotal: 0, defendersLeft: 1 }])
})
