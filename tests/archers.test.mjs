import assert from 'node:assert/strict'
import test from 'node:test'
import { archer, guard, troop } from '../src/content/creatures.ts'
import { enclose } from '../src/fort.ts'
import { generateLevel } from '../src/generation/level.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { radius, stride, towerRadius } from '../src/world.ts'

const field = generateLevel(42, 1)
const bow = archer.attacks[0]

test('changing the brush mid-stroke affects only new troops and archers stop behind infantry', () => {
  const horde = createHorde(field, 1)
  const stroke = createStroke(horde.spawn)
  stroke.sample({ type: 'down', x: -160, y: 0 })
  horde.select(troop.archer)
  stroke.sample({ type: 'move', x: -160, y: 10 })
  horde.select(troop.infantry)
  stroke.sample({ type: 'up', x: -160, y: 20 })
  for (let t = 0; t < 80; t++) horde.advance()
  const { count, data, hits } = horde.snapshot()
  assert.equal(count, 3)
  assert.deepEqual([data[5], data[stride + 5], data[2 * stride + 5]], [troop.infantry, troop.archer, troop.infantry])
  const distance = i => Math.hypot(data[i * stride], data[i * stride + 1]) - towerRadius - radius
  assert.ok(distance(1) <= bow.trigger && distance(1) > bow.trigger - archer.body.speed)
  assert.ok(distance(0) < 5 && distance(2) < 5)
  assert.ok(hits > 0)
})

test('a released arrow can win after its archer falls', () => {
  const guards = [{ x: 0, y: 0, creature: { ...guard, body: { ...guard.body, maxHp: 1 } } }]
  const horde = createHorde({ ...field, buildings: [], guards }, 2)
  horde.select(troop.archer)
  horde.spawn({ x: 20, y: 0 })
  for (let t = 0; t <= bow.impactTick - bow.flightTicks; t++) horde.advance()
  const launch = horde.snapshot()
  assert.equal(launch.arrows.length, 1)
  assert.equal(launch.arrows[0].impact, launch.tick + bow.flightTicks)
  for (let t = 1; t < bow.flightTicks; t++) horde.advance()
  const before = horde.snapshot()
  assert.equal(before.count, 0)
  assert.equal(before.casualties, 1)
  assert.equal(before.hits, 0)
  horde.advance()
  assert.ok(horde.cleared)
  assert.equal(horde.snapshot().hits, 1)
  assert.equal(horde.snapshot().arrows.length, 0)
})

test('a volley breaks a wall once, then fires through the breach', () => {
  const buildings = [{ x: 0, y: 0, maxHp: 1 }]
  const fort = enclose(buildings[0], 0, 0, 1)
  const horde = createHorde({ ...field, buildings, fort }, 3)
  horde.select(troop.archer)
  for (const y of [-10, 0, 10]) horde.spawn({ x: 110, y })
  for (let t = 0; t <= bow.impactTick; t++) horde.advance()
  const breached = horde.snapshot()
  assert.equal(breached.wallHp.filter(hp => !hp).length, 1)
  assert.equal(breached.hits, 1)
  assert.deepEqual(breached.hp, [1])
  for (let t = 0; t < bow.ticks && !horde.cleared; t++) horde.advance()
  assert.ok(horde.cleared)
  assert.equal(horde.snapshot().hits, 2)
})

test('archers walk around intact walls until they can shoot through the gate', () => {
  const fort = enclose(field.buildings[0], 0, 0, 20)
  const horde = createHorde({ ...field, fort }, 4)
  horde.select(troop.archer)
  horde.spawn({ x: 130, y: 0 })
  let frame = horde.snapshot()
  for (let t = 0; t < 180 && !frame.arrows.length; t++) {
    horde.advance()
    frame = horde.snapshot()
  }
  assert.equal(frame.arrows.length, 1)
  assert.ok(frame.data[1] > 60)
  assert.ok(frame.wallHp.every(hp => hp === fort.maxHp))
})
