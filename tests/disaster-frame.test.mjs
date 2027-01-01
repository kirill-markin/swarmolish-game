import assert from 'node:assert/strict'
import test from 'node:test'
import { createDisasterFrame } from '../src/rendering/disaster-frame.ts'
import { createArmyHorde } from '../src/simulation/horde.ts'
import { armySlot, unit } from '../src/content/units.ts'
import { settlementUnit } from '../src/content/creatures.ts'

test('the frozen battle projects a wave or vortex in world coordinates without changing the saved units', () => {
  const site = { id: 1, x: 510, y: 120 }
  const neighbor = { id: 2, x: 710, y: 120 }
  const slot = armySlot('humans', unit.worker)
  const level = {
    seed: 52, version: 30, number: 2, width: 768, height: 528, race: 'humans', roster: [slot],
    buildings: [0, 60].map(x => ({ kind: 'hut', maxHp: 1200, x, y: 0 })), towers: [],
    guards: [{ x: -40, y: 0, creature: settlementUnit('demons', unit.worker) }],
  }
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: -90, y: 0 }))
  const frame = battle.snapshot()
  const shot = { x: -300, y: 0, toX: 120, toY: 0, flightTicks: 10, impact: frame.tick + 5 }
  frame.arrows = [shot]
  frame.neighbors = [{ id: 2, frame: battle.snapshot() }]
  const troops = [{ x: 540, y: 120 }, { x: 850, y: 120 }]
  const field = { districts: new Map([[2, { site: neighbor, level }]]) }
  const project = spell => createDisasterFrame({ ...site, spell, radius: 120 }, frame, site, level, field, troops)
  const wave = project('cataclysm')
  const front = wave(.4)
  assert.deepEqual(front.frame.hp, [0, 1200])
  assert.equal(front.frame.guards[0].hp, 0)
  assert.equal(front.frame.wave(-90, 0), false)
  assert.equal(front.troops.length, 1)
  assert.equal(wave(1).frame.wave(-90, 0), true)
  assert.deepEqual(wave(1).frame.neighbors[0].frame.hp, [1200, 1200])
  const vortex = project('blackHole')
  const halfway = vortex(.5)
  assert.equal(halfway.frame.data[0], 45)
  assert.equal(halfway.frame.neighbors[0].frame.data[0], -255)
  assert.equal(halfway.frame.pulled.get(shot).x, 45)
  assert.equal(halfway.troops[0].x, 495)
  assert.equal(halfway.troops[1].x, 850)
  assert.equal(vortex(1).frame.data[0], 0)
  assert.deepEqual(frame.hp, [1200, 1200])
  assert.equal(frame.data[0], -90)
  assert.ok(frame.guards[0].hp)
  assert.equal(troops[0].x, 540)
})
