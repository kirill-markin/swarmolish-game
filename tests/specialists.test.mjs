import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { armySlot, unit, unitFor } from '../src/content/units.ts'
import { createArmyHorde } from '../src/simulation/horde.ts'

function arena(faction, slot, upgrades, defenders = []) {
  const creature = settlementUnit('humans', unit.infantry)
  return {
    seed: 52, version: 30, number: 2, width: 768, height: 528, race: 'humans',
    buildings: [{ kind: 'hut', maxHp: 1200, x: 200, y: 0 }], towers: [],
    guards: defenders.map(([x, y]) => ({ creature, x, y })), roster: [armySlot(faction, slot)], upgrades,
  }
}

function advance(battle, steps) {
  for (let i = 0; i < steps; i++) battle.advance()
  return battle.snapshot()
}

test('a Knight needs an uninterrupted run-up to charge an armored defender', () => {
  function openingHit(distance, rank) {
    const level = arena('humans', unit.fast, { 'humans.fast.chargeDamage': rank }, [[distance, 0]])
    const defender = level.guards[0].creature
    level.guards[0].creature = { ...defender, body: { ...defender.body, maxHp: 300 } }
    const battle = createArmyHorde(level, 1)
    assert.ok(battle.spawn({ x: 0, y: 0 }))
    const hp = battle.snapshot().guards[0].hp
    for (let i = 0; i < 50; i++) {
      const damage = hp - advance(battle, 1).guards[0].hp
      if (damage) return damage
    }
    assert.fail('Knight did not engage')
  }
  const ordinary = openingHit(22, 0)
  assert.equal(openingHit(22, 1), ordinary)
  assert.equal(openingHit(95, 0), 2 * ordinary)
  assert.equal(openingHit(95, 1), 5 * ordinary)
})

test('the Imp summon sprint survives a reload and ends after the opening dash', () => {
  const level = arena('demons', unit.worker, { 'demons.worker.speed': 1 })
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 0, y: 0 }))
  advance(battle, 3)
  const resumed = createArmyHorde(level, 2)
  resumed.restore(battle.save())
  const sprint = advance(resumed, 5)
  assert.equal(sprint.data[0], 60)
  assert.equal(advance(resumed, 1).data[0], Math.fround(60 + unitFor('demons', unit.worker).body.speed))
})

test('a Hellhound can leap over an allied medic only to reach wounded prey', () => {
  const level = arena('demons', unit.fast, { 'demons.fast.leap': 1 })
  const medic = settlementUnit('humans', unit.medic)
  level.guards.push({ x: 42, y: 0, creature: medic })
  level.roster.push(armySlot('humans', unit.medic))
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 0, y: 0 }))
  battle.select(level.roster[1])
  assert.ok(battle.spawn({ x: 12, y: 0 }))
  const saved = battle.save()
  saved.guards.slots[0].hp--
  const wounded = createArmyHorde(level, 2)
  wounded.restore(saved)
  assert.ok(advance(battle, 1).data[0] < 12)
  assert.ok(advance(wounded, 1).data[0] > 24)
  assert.ok(advance(wounded, 18).guards[0].hp < medic.body.maxHp - 1)
})

test('a trained Archer still releases the second shot after saving during a volley', () => {
  const level = arena('humans', unit.archer, { 'humans.archer.firingRate': 1 })
  const medic = settlementUnit('humans', unit.medic)
  level.guards.push({ x: 75, y: 0, creature: medic })
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 0, y: 0 }))
  assert.equal(advance(battle, 14).arrows.length, 1)
  const resumed = createArmyHorde(level, 2)
  resumed.restore(battle.save())
  assert.equal(advance(resumed, 6).arrows.length, 2)
  assert.equal(advance(resumed, 10).guards[0].hp, medic.body.maxHp - 2 * unitFor('humans', unit.archer).powers[0].damage)
})

test('a trained Maw swallows several small guards and remains full across a reload', () => {
  const level = arena('demons', unit.medic, { 'demons.medic.swallow': 1 }, [[25, -10], [25, 0], [25, 10]])
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 0, y: 0 }))
  const full = advance(battle, 25)
  assert.ok(full.guards.every(guard => !guard.hp))
  assert.deepEqual(full.meals, [{ target: -1, count: 3, full: true }])
  const resumed = createArmyHorde(level, 2)
  resumed.restore(structuredClone(battle.save()))
  const digesting = advance(resumed, 90)
  assert.deepEqual(digesting.meals, full.meals)
  assert.equal(digesting.data[0], full.data[0])
  const hungry = advance(resumed, 80)
  assert.ok(!hungry.meals?.length)
  assert.ok(hungry.data[0] > digesting.data[0])
})

test('Demolition Demons burst on impact and release their slot, but recall leaves the target intact', () => {
  const level = arena('demons', unit.engineer, { 'demons.engineer.ignite': 1 })
  const battle = createArmyHorde(level, 1)
  const spot = { x: 155, y: 0 }
  assert.ok(battle.spawn(spot))
  battle.recallAll()
  assert.equal(advance(battle, 10).hp[0], 1200)
  assert.ok(battle.spawn(spot))
  const frame = advance(battle, 20)
  assert.equal(frame.count, 0)
  assert.ok(frame.hp[0] <= 1200 - unitFor('demons', unit.engineer).powers[0].damage)
  assert.ok(frame.burning[0])
  assert.ok(battle.spawn(spot))
})

test('Spinecasters fan out across separate targets and poison survives a reload', () => {
  const level = arena('demons', unit.archer, { 'demons.archer.spines': 1, 'demons.archer.poison': 1 },
    [-20, -10, 0, 10, 20].map(y => [65, y]))
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 0, y: 0 }))
  const volley = advance(battle, 8)
  assert.equal(volley.arrows.filter(arrow => arrow.projectile === 'spine').length, 5)
  const hit = advance(battle, 8)
  const resumed = createArmyHorde(level, 2)
  resumed.restore(structuredClone(battle.save()))
  const poisoned = advance(resumed, 10)
  assert.ok(poisoned.guards.every((guard, i) => guard.hp < hit.guards[i].hp))
})

test('a defending Maw devours a small soldier without swallowing the Knight swapped into its slot', () => {
  const level = { ...arena('humans', unit.worker), race: 'demons', roster: [armySlot('humans', unit.worker), armySlot('humans', unit.fast)],
    guards: [{ x: 0, y: 0, creature: settlementUnit('demons', unit.medic) }] }
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 24, y: -7 }))
  battle.select(level.roster[1])
  assert.ok(battle.spawn({ x: 24, y: 8 }))
  const id = battle.snapshot().troopIds[1]
  const frame = advance(battle, 25)
  assert.equal(frame.count, 1)
  assert.equal(battle.inspect(id).tool, level.roster[1])
  assert.deepEqual(frame.meals, [{ target: 0, count: 1, full: false }])
})

test('Harpies fly to a fight, land to strike and lift light troops during an abduction', () => {
  const level = arena('demons', unit.flier, { 'demons.flier.abduction': 1 })
  const medic = settlementUnit('humans', unit.medic)
  level.guards.push({ x: 90, y: 0, creature: medic })
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 0, y: 0 }))
  assert.deepEqual(advance(battle, 10).airborne, [0])
  const lifted = advance(battle, 35)
  assert.deepEqual(lifted.airborne, [])
  assert.ok(lifted.lifted?.[0].height > 0)
  assert.equal(lifted.guards[0].hp, medic.body.maxHp - unitFor('demons', unit.flier).powers[0].damage)
  const dropped = advance(battle, 15)
  assert.ok(!dropped.lifted?.length)
  assert.ok(dropped.guards[0].hp < lifted.guards[0].hp)
})

test('a Harpy killing a medic on landing can take off above the next defender', () => {
  const level = arena('demons', unit.flier, { 'demons.flier.firstHit': 1, 'demons.flier.takeoff': 1 })
  level.guards.push({ x: 56, y: 0, creature: settlementUnit('humans', unit.medic) },
    { x: 85, y: 0, creature: settlementUnit('humans', unit.infantry) })
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 0, y: 0 }))
  assert.equal(advance(battle, 20).guards[0].hp, 0)
  const resumed = createArmyHorde(level, 2)
  resumed.restore(battle.save())
  assert.deepEqual(advance(resumed, 20).airborne, [0])
  assert.deepEqual(advance(resumed, 15).airborne, [])
})
