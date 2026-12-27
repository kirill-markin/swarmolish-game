import assert from 'node:assert/strict'
import test from 'node:test'
import { enclose, extent, overlaps, span } from '../src/fort.ts'
import { generateLevel } from '../src/generation/level.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { radius, stride } from '../src/world.ts'

test('the first siege has a guarded, passable gate with room to draw along all four faces', () => {
  const layouts = new Set()
  for (let seed = 0; seed < 32; seed++) {
    assert.equal(generateLevel(seed, 1).fort, undefined)
    assert.equal(generateLevel(seed, 2).fort, undefined)
    const level = generateLevel(seed, 3)
    const { fort, buildings, guards } = level
    const keep = buildings[fort.keep]
    layouts.add(fort.gate.x - keep.x)
    assert.ok(guards.some(g => Math.hypot(g.x - fort.gate.x, g.y - fort.gate.y) < g.creature.behavior.aggro))
    assert.ok(!fort.walls.some(w => overlaps(w, fort.gate.x, fort.gate.y, radius)))
    assert.ok(level.width / 2 - Math.abs(keep.x) >= extent + span)
    assert.ok(level.height / 2 - Math.abs(keep.y) >= extent + span)
    assert.deepEqual(generateLevel(seed, 3).fort, fort)
  }
  assert.equal(layouts.size, 2)
})

const field = generateLevel(42, 1)
const fort = enclose(field.buildings[0], 0, span, 20)

test('infantry drawn at a distance use the gate or break through the wall ahead', () => {
  const horde = createHorde({ ...field, fort }, 1)
  const stroke = createStroke(horde.spawn)
  horde.spawn({ x: fort.gate.x, y: 160 })
  for (const x of [-190, -200]) {
    stroke.sample({ type: 'down', x, y: -15 })
    stroke.sample({ type: 'up', x, y: 15 })
  }
  const side = fort.walls.findIndex(w => w.x === -extent && w.y === 0)
  const throughGate = new Set(), throughBreach = new Set()
  let frame = horde.snapshot()
  for (let tick = 0; tick < 340; tick++) {
    horde.advance()
    frame = horde.snapshot(frame.data.buffer)
    for (let i = 0; i < frame.data.length; i += stride) {
      const x = frame.data[i], y = frame.data[i + 1]
      for (let k = 0; k < fort.walls.length; k++) {
        if (frame.wallHp[k]) assert.ok(!overlaps(fort.walls[k], x, y, radius))
      }
      if (Math.abs(y - extent) < 2 && Math.abs(x - fort.gate.x) < span / 2) throughGate.add(i)
      if (Math.abs(x + extent) < 2 && Math.abs(y) < span / 2) {
        assert.equal(frame.wallHp[side], 0)
        throughBreach.add(i)
      }
    }
  }
  assert.ok(throughGate.has(0))
  assert.ok(throughBreach.size > 4)
  assert.equal(frame.wallHp.filter(life => !life).length, 1)
  assert.ok(frame.hp[0] < field.buildings[0].maxHp)
  const wallDamage = frame.wallHp.reduce((sum, life) => sum + fort.maxHp - life, 0)
  assert.equal(frame.hits, 2 * wallDamage + field.buildings[0].maxHp - frame.hp[0])
  horde.spawn({ x: 0, y: 70 })
  assert.equal(horde.snapshot().count, frame.count)
})

test('the last keep takes its walls down with it and replay restores protection', () => {
  const level = { ...field, fort, buildings: [{ x: 0, y: 0, maxHp: 1 }] }
  for (const id of [1, 2]) {
    const horde = createHorde(level, id)
    horde.spawn({ x: 0, y: 68 })
    horde.spawn(fort.gate)
    assert.equal(horde.snapshot().count, 0)
    horde.spawn({ x: fort.gate.x, y: 160 })
    for (let t = 0; t < 300 && !horde.cleared; t++) horde.advance()
    const result = horde.snapshot()
    assert.ok(horde.cleared)
    assert.equal(result.hits, 1)
    assert.ok(result.wallHp.every(life => !life))
  }
})
