import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveGuard, troop } from '../src/content/creatures.ts'
import { battleHint, objectives } from '../src/guidance.ts'
import { reserveTicks } from '../src/simulation/guards.ts'
import { createHorde } from '../src/simulation/horde.ts'

const level = {
  seed: 42, version: 4, number: 10, width: 720, height: 480,
  buildings: [{ x: 0, y: -140, maxHp: 600 }],
  towers: [
    { x: -220, y: 30, kind: 'workshop', maxHp: 1 },
    { x: -110, y: 30, maxHp: 120 },
    { x: 20, y: 30, kind: 'arsenal', maxHp: 1 },
    { x: 220, y: 30, kind: 'barracks', maxHp: 100 },
  ],
  guards: [{ x: 130, y: 30, creature: resolveGuard(1, 25, 29), reserveFor: 3 }],
}

test('objectives separate support sites and count only deployed guards, including replacements', () => {
  const horde = createHorde(level, 1)
  const initial = { keeps: 1, guards: 0, towers: 1, workshop: 1, arsenal: 1, barracks: 1 }
  assert.deepEqual(objectives(level, undefined), initial)
  const before = horde.snapshot()
  assert.deepEqual(objectives(level, before), initial)
  assert.equal(battleHint(level, before, [troop.infantry], initial).kind, 'arsenal')
  const advance = ticks => {
    for (let t = 0; t < ticks; t++) horde.advance()
    return horde.snapshot()
  }
  assert.equal(objectives(level, advance(reserveTicks)).guards, 1)
  horde.spawn({ x: 149, y: 30 })
  const fallen = advance(8)
  assert.equal(objectives(level, fallen).guards, 0)
  assert.equal(objectives(level, advance(reserveTicks)).guards, 1)
  horde.spawn({ x: -7, y: 30 })
  const next = advance(8)
  const left = objectives(level, next)
  assert.deepEqual(left, { ...initial, guards: 1, arsenal: 0 })
  assert.equal(battleHint(level, next, [troop.infantry], left).kind, 'barracks')
})

test('workshop advice depends on a surviving building within repair range', () => {
  const hint = hp => {
    const frame = { hp, guards: [] }
    return battleHint(level, frame, [troop.infantry], objectives(level, frame))
  }
  assert.equal(hint([600, 1, 120, 0, 0]).detail, 'Cut off nearby repairs')
  assert.equal(hint([600, 1, 0, 0, 0]).detail, 'Draw troops beside it')
})
