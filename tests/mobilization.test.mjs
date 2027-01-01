import assert from 'node:assert/strict'
import test from 'node:test'
import { citySectionAt, insideCity } from '../src/city-wall.ts'
import { settlementUnit } from '../src/content/creatures.ts'
import { materialId } from '../src/content/materials.ts'
import { armySlot, unit, unitCatalogs } from '../src/content/units.ts'
import { enclose, protectedGround } from '../src/fort.ts'
import { stepMs } from '../src/world-core.ts'
import { createBattleHorde, extendField } from '../src/simulation/battle-horde.ts'
import * as defenses from '../src/simulation/defenses.ts'
import { createArmyHorde, createHorde, resolveCatalogBattle } from '../src/simulation/horde.ts'

const center = { x: 0, y: 0 }
const cityWall = { center, columns: 13, rows: 13, gates: [19, 45], posts: [],
  material: materialId.stone, maxHp: 500, gateMaxHp: 500 }
const guard = { x: -180, y: 0, creature: settlementUnit('humans', unit.infantry) }
const level = {
  seed: 54, width: 1920, height: 1080, race: 'humans', number: 12, towers: [],
  buildings: [{ x: 810, y: 0, kind: 'hut', maxHp: 1200 }], guards: [guard],
}

function advance(battle, steps) {
  for (let i = 0; i < steps; i++) battle.advance()
  return battle.snapshot()
}

test('a remote alarm sends the Judge beyond the walls to the wizard and ends pursuit outside the district', () => {
  const judge = { ...guard, creature: settlementUnit('humans', unit.legendary) }
  const input = resolveCatalogBattle({ ...level, guards: [judge], cityWall }, unitCatalogs.demons, [unit.worker])
  const summons = { tick: 0, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {},
    wizard: { x: 560, y: 0 }, wizardLife: { hp: 100, vulnerable: true, recoverAt: 0 } }
  const battle = createBattleHorde(extendField(input, { width: 4320, height: 3480 }), 1, defenses, summons)
  assert.equal(advance(battle, 12).wartime, false)
  assert.ok(battle.spawn({ x: 760, y: 0 }))
  battle.recallAll()
  const response = advance(battle, 330)
  assert.ok(response.wartime && response.guards[0].x > 300)
  summons.wizard.x = 1300
  assert.ok(advance(battle, 350).guards[0].x <= judge.x + 1)
})

test('a distant town guard joins a border skirmish and can travel beyond its former post radius', () => {
  const town = { id: 8, race: 'humans', level: 32 }
  const post = { ...guard, x: 700 }
  const battle = createHorde({ ...level, town, guards: [guard, post] }, 1)
  const rival = createHorde({ ...level, guards: [{ ...guard, x: 0 }] }, 2)
  battle.connectNeighbors([{ military: rival.military, x: 760, y: 0 }])
  const response = advance(battle, 420)
  assert.ok(response.wartime && response.guards[0].x > 390)
})

test('a guard crosses closed keep and city gates to defend an outlying hut, then returns through both', () => {
  const home = { x: -56, y: -18, creature: settlementUnit('humans', unit.infantry) }
  const level = { seed: 54, width: 840, height: 720, race: 'humans', number: 12, cityWall, fort: enclose(center, 0, 36, 500),
    buildings: [{ ...center, kind: 'hut', maxHp: 1000 }, { x: 280, y: 70, kind: 'hut', maxHp: 10000 }], guards: [home], towers: [] }
  const battle = createHorde(level, 1, unitCatalogs.demons)
  assert.ok(battle.spawn({ x: 245, y: 70 }))
  const gate = citySectionAt(cityWall, cityWall.gates[0])
  assert.ok(battle.barriers.blocked(gate.x, gate.y, 3))
  assert.equal(battle.barriers.clearPath(gate.x - 24, gate.y - 18, { x: gate.x + 24, y: gate.y + 18 }, 0), false)
  for (let tick = 0; tick < 650; tick++) {
    battle.advance()
    const frame = battle.snapshot()
    assert.ok(!frame.keepGate.open && !frame.cityWall.open[gate.index])
    assert.ok(!frame.keepGate.breached && !frame.cityWall.breached)
    if (frame.guards[0].attackTick >= 0) {
      const { x, y } = frame.guards[0]
      assert.equal(insideCity(cityWall, x, y, 0), false)
    }
  }
  const { count, guards: [guard] } = battle.snapshot()
  assert.equal(count, 0)
  assert.ok(protectedGround(level, guard.x, guard.y, 0))
})

test('peace returns stranded survivors to free posts and resumes patrols for either owner', () => {
  const patrol = [center, { x: 80, y: 0 }]
  const guards = [guard, { ...guard, x: -170 }, { ...guard, ...center, patrol }, { ...guard, x: 250 }]
  for (const town of [undefined, { id: 8, race: 'humans', level: 32 }]) {
    const field = { ...level, guards, town }
    const battle = createHorde(field, 1)
    battle.military.alert()
    const saved = battle.save()
    saved.tick = Math.round(120_000 / stepMs) - 2
    const { slots, patrolEnds, active } = saved.guards
    Object.assign(slots[0], { x: -500, hp: 7 })
    slots[1].x = guard.x
    slots[2].y = 280
    patrolEnds[2] = 1
    slots[3].hp = 0
    active.pop()
    const resumed = createHorde(field, 2)
    resumed.restore(saved)
    assert.ok(advance(resumed, 1).guards[0].x < -450)
    const peace = advance(resumed, 1)
    assert.equal(peace.wartime, false)
    const [survivor, neighbor, walker, dead] = peace.guards
    assert.equal(survivor.hp, 7)
    assert.equal(dead.hp, 0)
    assert.ok(Math.hypot(survivor.x - guard.x, survivor.y - guard.y) <= 15)
    assert.ok(Math.hypot(survivor.x - neighbor.x, survivor.y - neighbor.y) >= 2 * guard.creature.body.radius)
    assert.deepEqual([walker.x, walker.y], [80, 0])
    assert.ok(advance(resumed, 25).guards[2].x < 80)
  }
})

test('a siege saved with guard-relative wall IDs resumes the same gate strike', () => {
  const keep = { x: 0, y: 0, kind: 'keep', maxHp: 1200 }
  const fort = enclose(keep, 0, 36, 90)
  const guard = { x: -210, y: 0, creature: settlementUnit('humans', unit.worker) }
  const level = { seed: 52, version: 30, number: 8, width: 768, height: 528, race: 'humans',
    buildings: [keep], fort, guards: [guard], towers: [], roster: [armySlot('humans', unit.engineer)] }
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: fort.gate.x + 21, y: fort.gate.y + 21 }))
  advance(battle, 16)
  const saved = battle.save()
  delete saved.wallBase
  saved.targets[0] = saved.hp.length + saved.guards.slots.length + fort.walls.length
  const resumed = createArmyHorde(level, 2)
  resumed.restore(saved)
  assert.deepEqual(resumed.save().targets, battle.save().targets)
  assert.equal(advance(resumed, 40).keepGate.hp, 0)
})
