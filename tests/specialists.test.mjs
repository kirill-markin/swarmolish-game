import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { materialFor, materialId } from '../src/content/materials.ts'
import { resolveDamage } from '../src/content/matchups.ts'
import { armySlot, unit, unitFor } from '../src/content/units.ts'
import { validateBattleHeader } from '../src/live-save.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import * as defenses from '../src/simulation/defenses.ts'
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

test('penetration offsets armor equally on bodies and wood without bypassing stone or granting a breach', () => {
  const claws = unitFor('demons', unit.fast).powers[0]
  const wood = materialFor(materialId.wood)
  for (const [armor, expected] of [[0, 16], [2, 16], [3, 8], [5, 4], [7, 3]]) {
    assert.equal(resolveDamage(claws, armor), expected)
    assert.equal(resolveDamage(claws, { material: wood, armor }), expected)
    assert.equal(resolveDamage(claws, { wall: wood, armor }), expected)
  }
  assert.equal(resolveDamage({ ...claws, penetration: 10 }, { wall: materialFor(materialId.stone), armor: 7 }), 0)
  assert.equal(resolveDamage(unitFor('demons', unit.flier).powers[0], { wall: wood, armor: 0 }), 0)
})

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

test('Trample clears both sides of a charge even when Gallop kills the first defender', () => {
  function charge(rank) {
    const level = arena('humans', unit.fast, {
      'humans.fast.chargeDamage': 1, 'humans.fast.pierce': 1, 'humans.fast.knockback': rank,
    }, [[90, 0]])
    for (const y of [-18, 18]) level.guards.push({ x: 94, y, creature: settlementUnit('humans', unit.medic) })
    const battle = createArmyHorde(level, 1)
    assert.ok(battle.spawn({ x: 0, y: 0 }))
    const [front, left, right] = advance(battle, 24).guards
    assert.equal(front.hp, 0)
    return [left.y, right.y]
  }
  assert.deepEqual(charge(0), [-18, 18])
  assert.deepEqual(charge(1), [-50, 50])
})

test('Execution finishes wounded defenders below 35% but spares siege equipment', () => {
  function bite(slot, hp) {
    const level = arena('demons', unit.fast, { 'demons.fast.execute': 1 }, [[22, 0]])
    level.guards[0].creature = settlementUnit('humans', slot)
    const battle = createArmyHorde(level, 1)
    assert.ok(battle.spawn({ x: 0, y: 0 }))
    const saved = battle.save()
    saved.guards.slots[0].hp = hp
    const wounded = createArmyHorde(level, 2)
    wounded.restore(saved)
    return advance(wounded, 14).guards[0].hp
  }
  const { maxHp, armor } = unitFor('humans', unit.infantry).body
  const threshold = Math.ceil(maxHp * 35 / 100)
  const attack = unitFor('demons', unit.fast).powers[0]
  assert.equal(bite(unit.infantry, threshold), threshold - resolveDamage(attack, armor))
  assert.equal(bite(unit.infantry, threshold - 1), 0)
  assert.equal(bite(unit.engineer, threshold - 1), threshold - 1 - attack.damage)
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

test('a trained Archer finishes a saved volley even if the first shot predates penetration', () => {
  const level = arena('humans', unit.archer, { 'humans.archer.firingRate': 1 })
  const medic = settlementUnit('humans', unit.medic)
  level.guards.push({ x: 75, y: 0, creature: medic })
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 0, y: 0 }))
  assert.equal(advance(battle, 14).arrows.length, 1)
  for (const legacy of [false, true]) {
    const saved = battle.save()
    if (legacy) delete saved.flights.values().next().value[0].attack.penetration
    const resumed = createArmyHorde(level, 2)
    resumed.restore(saved)
    assert.equal(advance(resumed, 6).arrows.length, 2)
    assert.equal(advance(resumed, 10).guards[0].hp, medic.body.maxHp - 2 * unitFor('humans', unit.archer).powers[0].damage)
  }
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

test('a trained Peasant collapses wood on the axe hit that leaves one third of its health', () => {
  for (const collapse of [0, 1]) {
    const level = arena('humans', unit.worker, { 'humans.worker.woodDamage': 1, 'humans.worker.torches': collapse })
    const peasant = unitFor('humans', unit.worker)
    const [target] = resolveBattleInput(level, level.roster).sites
    const damage = resolveDamage(peasant.powers[0], target, peasant.combatRole, level.upgrades)
    level.buildings[0].maxHp = 3 * damage
    const battle = createArmyHorde(level, 1)
    assert.ok(battle.spawn({ x: 155, y: 0 }))
    assert.equal(advance(battle, 20).hp[0], 2 * damage)
    assert.equal(advance(battle, 32).hp[0], collapse ? 0 : damage)
  }
})

test('Demolition Demons burst on impact and reserve their own slot, but recall skips both effects', () => {
  const level = arena('demons', unit.engineer, { 'demons.engineer.ignite': 1 })
  const battle = createArmyHorde(level, 1)
  const spot = { x: 155, y: 0 }
  assert.ok(battle.spawn(spot))
  battle.recallAll()
  assert.equal(advance(battle, 10).hp[0], 1200)
  assert.equal(battle.snapshot().deathCooldowns, undefined)
  assert.ok(battle.spawn(spot))
  const frame = advance(battle, 20)
  assert.equal(frame.count, 0)
  assert.ok(frame.hp[0] <= 1200 - unitFor('demons', unit.engineer).powers[0].damage)
  assert.equal(frame.burning[0], 0)
  assert.equal(frame.deathCooldowns[level.roster[0]].count, 1)
  assert.ok(battle.spawn(spot))
})

test('demolition slots recover independently across districts and reload, batching simultaneous losses', () => {
  const level = arena('demons', unit.engineer, {})
  const [slot] = level.roster
  const input = resolveBattleInput(level, level.roster)
  const clock = () => ({ tick: 100, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {} })
  const summons = clock()
  const battles = new Map([1, 2].map(id => [id, createBattleHorde(input, id, defenses, summons)]))
  const spot = { x: 155, y: 0 }
  function detonate(wave) {
    for (const battle of wave) assert.ok(battle.spawn(spot))
    for (let i = 0; i < 30 && wave[0].count; i++) {
      summons.tick++
      for (const battle of wave) battle.advance()
    }
    for (const battle of wave) assert.equal(battle.count, 0)
    return summons.tick + 300
  }
  const first = detonate([...battles.values()])
  const second = detonate([battles.get(1)])
  const state = structuredClone(defenses.battleSaves(defenses, battles, summons).save())
  assert.deepEqual([...state.demolition.batches], [[first, 2], [second, 1]])
  const header = { simulation: state, country: new Float64Array(), erased: 0 }
  validateBattleHeader(header)
  const restored = clock()
  defenses.battleSaves(defenses, new Map(), restored).restore(state, [])
  const other = createBattleHorde(input, 3, defenses, restored)
  assert.deepEqual(other.snapshot().deathCooldowns[slot], { count: 3, next: first })
  for (const y of [-80, -40]) assert.ok(other.spawn({ x: 0, y }))
  restored.tick = first - 1
  const reason = {}
  assert.equal(other.canSummon(slot, reason), false)
  assert.deepEqual(reason, { cooldown: true })
  restored.tick++
  for (const y of [0, 40]) assert.ok(other.spawn({ x: 0, y }))
  assert.deepEqual(other.snapshot().deathCooldowns[slot], { count: 1, next: second })
  assert.equal(other.canSummon(slot), false)
  restored.tick = second
  assert.ok(other.spawn({ x: 0, y: 80 }))
  assert.equal(other.snapshot().deathCooldowns, undefined)
})

test('a chain reaches a second building but spares a nearby demon with no target in blast range', () => {
  for (const chain of [0, 1]) {
    const level = arena('demons', unit.engineer, { 'demons.engineer.ignite': chain, 'demons.engineer.blastRadius': 1 })
    level.buildings.push({ ...level.buildings[0], y: 84 })
    const battle = createArmyHorde(level, 1)
    for (const [x, y] of [[155, 0], [130, 42], [128, 70], [80, 73]]) assert.ok(battle.spawn({ x, y }))
    const frame = advance(battle, 12)
    assert.equal(frame.count, chain ? 1 : 3)
    const damage = unitFor('demons', unit.engineer).powers[0].damage
    assert.deepEqual(frame.hp, chain ? [1200 - 2 * damage, 1200 - damage - Math.ceil(damage / 2)] : [1200 - damage, 1200])
  }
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

test('a lethal dive grabs an armored neighbor and drops it on another guard across a reload', () => {
  const level = arena('demons', unit.flier, {
    'demons.flier.firstHit': 1, 'demons.flier.takeoff': 1, 'demons.flier.abduction': 1,
  }, [[76, 0], [108, 0]])
  level.guards.unshift({ x: 56, y: 0, creature: settlementUnit('humans', unit.medic) })
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 0, y: 0 }))
  const dive = advance(battle, 22)
  assert.equal(dive.guards[0].hp, 0)
  assert.equal(dive.lifted[0].index, 1)
  const resumed = createArmyHorde(level, 2)
  resumed.restore(structuredClone(battle.save()))
  const fall = advance(resumed, 19)
  assert.ok(fall.guards[1].x > dive.guards[1].x)
  assert.deepEqual(fall.guards.map(g => g.hp), [0, dive.guards[1].hp - 36, dive.guards[2].hp - 56])
})

test('a defending Crusher sweeps the front of a swarm while the flank and rear stay safe', () => {
  const creature = settlementUnit('demons', unit.infantry)
  const level = { ...arena('humans', unit.worker), race: 'demons', guards: [{ x: 0, y: 0, creature }] }
  const battle = createArmyHorde(level, 1)
  for (const [x, y] of [[14, 0], [16, -10], [16, 10], [-18, 0], [0, 18]]) assert.ok(battle.spawn({ x, y }))
  const ids = Array.from(battle.snapshot().troopIds)
  const full = unitFor('humans', unit.worker).body.maxHp
  advance(battle, creature.powers[0].impactTick + 1)
  assert.deepEqual(ids.map(id => (battle.inspect(id)?.hp ?? 0) < full), [true, true, true, false, false])
})

test('a charge pierces a short file of light troops and Running Lance extends it without hitting the flank', () => {
  for (const rank of [0, 1]) {
    const level = arena('humans', unit.fast, { 'humans.fast.pierce': rank }, [[90, 0]])
    const peasant = settlementUnit('humans', unit.worker)
    level.guards.push({ x: 119, y: 0, creature: peasant }, { x: 90, y: 18, creature: settlementUnit('humans', unit.medic) },
      { x: 136, y: 0, creature: peasant })
    const battle = createArmyHorde(level, 1)
    assert.ok(battle.spawn({ x: 0, y: 0 }))
    const before = battle.snapshot().guards
    const { guards } = advance(battle, 30)
    assert.deepEqual(guards.map((g, i) => g.hp < before[i].hp), [true, true, false, !!rank])
  }
})
