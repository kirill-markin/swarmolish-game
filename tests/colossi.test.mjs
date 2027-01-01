import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { ground } from '../src/content/ground.ts'
import { materialId } from '../src/content/materials.ts'
import { armySlot, unit, unitFor } from '../src/content/units.ts'
import { enclose } from '../src/fort.ts'
import { drawMagic } from '../src/rendering/magic.ts'
import { sigilX } from '../src/rendering/magic-tiles.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import * as defenses from '../src/simulation/defenses.ts'
import { createArmyHorde } from '../src/simulation/horde.ts'
import { stepMs } from '../src/world-core.ts'

function arena(faction, upgrades) {
  const hut = { kind: 'hut', maxHp: 1200, y: 0 }
  return {
    seed: 52, version: 30, number: 2, width: 768, height: 528, race: 'humans',
    buildings: [{ ...hut, x: 80 }, { ...hut, x: 192 }, { ...hut, x: 120, y: 110 }],
    guards: [], towers: [], roster: [armySlot(faction, unit.legendary), armySlot(faction, unit.worker)], upgrades,
  }
}

function advance(battle, steps) {
  for (let i = 0; i < steps; i++) battle.advance()
  return battle.snapshot()
}

function marks(frame) {
  const view = { cx: 384, cy: 264, w: 768, h: 528 }
  const labels = []
  drawMagic(view, frame, [], 0, 0, false, false, labels, { x: view.w, y: 0 })
  return labels.filter((_, i) => i % 8 === 2)
}

test('the Judge winds up a slash, drops cover on impact, and can train to cleave a second roof', () => {
  const power = unitFor('humans', unit.legendary).powers[0]
  for (const rank of [0, 1]) {
    const level = arena('humans', { 'humans.legendary.cleave': rank, 'humans.legendary.pillar': 1 })
    const battle = createArmyHorde(level, 1)
    assert.ok(battle.spawn({ x: -12, y: 0 }))
    const before = advance(battle, power.impactTick)
    assert.ok(before.colossi.some(effect => effect.kind === 'presence'))
    assert.ok(before.colossi.some(effect => effect.kind === 'judgment'))
    assert.ok(marks(before).includes(sigilX.judgment))
    assert.ok(!marks(before).includes(sigilX.star))
    assert.deepEqual(before.hp, [1200, 1200, 1200])
    const after = advance(battle, 1)
    assert.deepEqual(after.hp, [1200 - power.damage, 1200 - rank * power.damage, 1200])
    assert.deepEqual(after.airborne, [])
    assert.deepEqual(after.colossi.map(effect => effect.kind), ['sacredGround'])
    assert.ok(marks(after).includes(sigilX.star))
    battle.recallAll()
    assert.equal(battle.count, 0)
    assert.ok(!battle.snapshot().colossi.some(effect => effect.kind === 'pillar'))
  }
})

test('the Lord sustains a fixed breath through reload, ignites wood and leaves trained fire behind', () => {
  const level = arena('demons', { 'demons.legendary.burningGround': 1 })
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 0, y: 0 }))
  const before = advance(battle, unitFor('demons', unit.legendary).powers[0].impactTick + 1)
  assert.ok(before.burning[0] > 0)
  assert.ok(before.colossi.some(effect => effect.kind === 'hellfire' && effect.facing === 0))
  const resumed = createArmyHorde(level, 2)
  resumed.restore(structuredClone(battle.save()))
  const after = advance(resumed, 40)
  assert.ok(after.hp[0] < before.hp[0])
  assert.equal(after.hp[2], 1200)
  assert.ok(after.colossi.some(effect => effect.kind === 'fireTrail'))
  assert.deepEqual(after.hp, advance(battle, 40).hp)
})

test('a defending Lord slowly turns to face a ground target, then commits to its cone', () => {
  const creature = settlementUnit('demons', unit.legendary)
  const level = { ...arena('humans', {}), race: 'demons', buildings: [], guards: [{ x: 0, y: 0, creature }] }
  const battle = createArmyHorde(level, 1)
  battle.select(armySlot('humans', unit.worker))
  assert.ok(battle.spawn({ x: -90, y: 0 }))
  const turning = advance(battle, 1).guards[0]
  assert.equal(turning.attackTick, -1)
  assert.ok(turning.facing > Math.PI / 2 && turning.facing < Math.PI)
  const hit = advance(battle, 48)
  assert.equal(hit.count, 0)
  assert.ok(hit.colossi.some(effect => effect.kind === 'hellfire'))
})

test('city guardians cross the keep for a distant wall attack and return to patrol when the raid ends', () => {
  const center = { x: 0, y: 0 }
  const cityWall = { center, profile: 3, columns: 26, rows: 26, gates: [13, 65], posts: [],
    material: materialId.stone, maxHp: 500, gateMaxHp: 200 }
  const keep = { x: 220, y: 0, kind: 'keep', maxHp: 2000 }
  const hut = { x: 700, y: 0, kind: 'hut', maxHp: 1200 }
  const patrol = [{ x: -54, y: 0 }, { x: 54, y: 0 }]
  for (const race of ['humans', 'demons']) {
    const creature = settlementUnit(race, unit.legendary)
    const battle = createArmyHorde({ ...arena('humans', {}), race, width: 1800, height: 1800, cityWall,
      buildings: [keep, hut], fort: enclose(keep, 0, 36, 200), guards: [{ ...center, creature, patrol }] }, 1)
    battle.select(armySlot('humans', unit.worker))
    assert.ok(advance(battle, 25).guards[0].x < 0)
    assert.ok(battle.spawn({ x: 668, y: 0 }))
    const responder = advance(battle, Math.ceil(490 / creature.body.speed) + 38).guards[0]
    assert.ok(responder.x > 450, race)
    assert.equal(responder.y, 0)
    assert.equal(!!responder.airborne, race === 'humans')
    for (let i = 0; i < 120 && battle.count; i++) battle.advance()
    assert.equal(battle.count, 0, race)
    assert.ok(!battle.snapshot().guards[0].airborne)
    const returned = advance(battle, Math.ceil(740 / creature.body.speed)).guards[0]
    assert.ok(Math.abs(returned.x) <= 54, race)
    assert.equal(!!returned.airborne, race === 'humans')
  }
})

const archerSlot = armySlot('humans', unit.archer)

function guardianBattle(race, wizard, ...otherPosts) {
  const creature = settlementUnit(race, unit.legendary)
  const roster = [armySlot('humans', unit.worker), archerSlot]
  const level = resolveBattleInput({ ...arena('humans', {}), race, roster, width: 3000,
    buildings: [{ x: -230, y: -145, kind: 'hut', maxHp: 1200 }],
    guards: [{ x: 0, y: 0, creature }, ...otherPosts.map(p => ({ ...p, creature }))],
    abilities: new Set(['magicalPresenceII']) }, roster)
  level.guardianTerritory = Int32Array.of(650, -200, 2400, -200, 2400, -200, 2400, 200,
    2400, 200, 650, 200, 650, 200, 650, -200)
  // Keep the same archer alive through repeated sweeps.
  const archer = level.unitSpecs.player[archerSlot]
  archer.body = { ...archer.body, maxHp: 10000 }
  const summons = { tick: 0, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {},
    wizard, wizardLife: { hp: 16, vulnerable: true, recoverAt: 0 } }
  const battle = createBattleHorde(level, 1, defenses, summons, { x: 1000, y: 0 })
  return { battle, summons, creature }
}

test('giant city guardians split between the wizard and the largest assault through a reload', () => {
  for (const race of ['humans', 'demons']) {
    const create = () => guardianBattle(race, { x: 0, y: 0 }, { x: 0, y: 70 })
    const { battle } = create()
    assert.ok(battle.spawn({ x: -180, y: -145 }))
    for (const x of [720, 760]) assert.ok(battle.spawn({ x, y: 70 }))
    const [hunter, responder] = advance(battle, 60).guards
    assert.ok(hunter.x < -25 && responder.x > 25, race)
    const { battle: resumed } = create()
    resumed.restore(structuredClone(battle.save()))
    const [chasing, defending] = advance(resumed, 30).guards
    assert.ok(chasing.x < hunter.x && defending.x > responder.x, race)
    resumed.select(archerSlot)
    for (const x of [-220, -200, -180, -160]) assert.ok(resumed.spawn({ x, y: 70 }))
    const shifted = advance(resumed, 125).guards[1]
    assert.ok(shifted.x < defending.x, race)
  }
})

test('one soldier sustains a cross-border hunt until recall, then wizard re-entry restarts it', () => {
  for (const race of ['humans', 'demons']) {
    const { battle, summons, creature } = guardianBattle(race, { x: 350, y: 0 })
    assert.ok(battle.spawn({ x: -180, y: -145 }))
    const travel = Math.ceil(370 / creature.body.speed) + 20
    assert.ok(advance(battle, travel).guards[0].x < -350, race)
    battle.recallAll()
    assert.ok(Math.abs(advance(battle, travel + 50).guards[0].x) < 1, race)
    assert.ok(summons.wizardLife.hp > 0, race)
    summons.wizard.x = 710
    advance(battle, 300)
    assert.equal(summons.wizardLife.hp, 0, race)
  }
})

test('a summon in an overlapping district keeps a distant guardian active offscreen without mobilizing the city', () => {
  const { battle, summons } = guardianBattle('humans', { x: -900, y: 0 })
  const encounters = new Map([[1, battle]])
  const region = defenses.battleRegion(encounters, ({ level }, origin) => createBattleHorde(level, 1, defenses, summons, origin), summons)
  const sites = [{ id: 1, x: 1000, y: 0 }, { id: 2, x: 1500, y: 0 }]
  const { roster } = battle.military.bounds
  const level = resolveBattleInput({ ...arena('humans', {}), roster, abilities: new Set(['magicalPresenceII']),
    buildings: [{ x: 0, y: 40, kind: 'hut', maxHp: 3000 }] }, roster)
  region.update({ sites, sessionId: 1, visible: 0, add: [{ id: 2, level }] })
  assert.ok(encounters.get(2).spawn({ x: 0, y: 90 }))
  for (let i = 0; i < 950; i++) region.advance()
  const frame = region.background()
  region.frame(frame, [], [])
  assert.equal(frame.roamingGuardians[0].id, 1)
  assert.ok(frame.roamingGuardians[0].x < -500)
  assert.equal(battle.wartime, false)
  encounters.get(2).recallAll()
  for (let i = 0; i < 980; i++) region.advance()
  assert.ok(Math.abs(battle.snapshot().guards[0].x) < 1)
})

test('20 seconds of retaliation give way to 20 seconds of pursuit before a fresh arrow can distract again', () => {
  const wizard = { x: 2300, y: 0 }
  const { battle, creature } = guardianBattle('demons', wizard)
  const duration = Math.round(20000 / stepMs)
  const before = advance(battle, 35).guards[0]
  assert.ok(before.x > 0 && before.hp === creature.body.maxHp)
  battle.select(archerSlot)
  assert.ok(battle.spawn({ x: before.x - 60, y: 0 }))
  const fighting = advance(battle, duration).guards[0]
  assert.ok(fighting.hp < before.hp && fighting.attackTick >= 0)
  const { battle: resumed } = guardianBattle('demons', wizard)
  resumed.restore(structuredClone(battle.save()))
  const pursuing = advance(resumed, duration - 120).guards[0]
  assert.ok(pursuing.x > fighting.x + 300)
  resumed.select(archerSlot)
  assert.ok(resumed.spawn({ x: pursuing.x - 60, y: 0 }))
  const chasing = advance(resumed, 120).guards[0]
  assert.ok(chasing.hp < pursuing.hp && chasing.x > pursuing.x + 100)
  resumed.recallAll()
  const focused = advance(resumed, 60).guards[0]
  assert.ok(focused.x > chasing.x + 50)
  assert.ok(resumed.spawn({ x: focused.x - 60, y: 0 }))
  const distracted = advance(resumed, 110).guards[0]
  assert.ok(distracted.hp < focused.hp && distracted.attackTick >= 0)
})

test('summoned colossi cross an intact city wall and mountains without blocking allies or losing their combat layer', () => {
  const width = 840, height = 720
  const cells = Array.from({ length: width * height / 144 }, (_, i) =>
    i % 70 >= 18 && i % 70 <= 26 ? ground.mountain : ground.grass)
  const center = { x: 0, y: 0 }
  const cityWall = { center, columns: 13, rows: 13, gates: [19, 45], posts: [],
    material: materialId.stone, maxHp: 1000, gateMaxHp: 600 }
  const building = { ...center, kind: 'hut', maxHp: 5000 }
  for (const race of ['humans', 'demons']) {
    const level = { ...arena(race, {}), width, height, cityWall, terrain: { cells, trail: [] }, buildings: [building] }
    const battle = createArmyHorde(level, 1)
    const start = { x: -360, y: 0 }
    assert.ok(battle.spawn(start))
    battle.select(armySlot(race, unit.worker))
    assert.ok(battle.spawn(start))
    assert.equal(battle.count, 2)
    const walls = battle.snapshot().cityWall.hp
    const crossing = advance(battle, Math.ceil(175 / unitFor(race, unit.legendary).body.speed))
    assert.ok(crossing.data[0] > -190)
    assert.equal(crossing.data[1], 0)
    assert.equal(crossing.airborne.includes(0), race === 'humans')
    assert.deepEqual(crossing.cityWall.hp, walls)
    const impact = advance(battle, 60)
    assert.ok(impact.hp[0] < building.maxHp, race)
    assert.deepEqual(impact.airborne, [])
    if (race === 'demons') assert.ok(advance(battle, 60).data[0] > impact.data[0])
  }
})

test('both colossi can breach intact walls and damage a keep without siege support', () => {
  const keep = { x: 0, y: 0, kind: 'keep', maxHp: 2000 }
  for (const race of ['humans', 'demons']) {
    const level = { ...arena(race, {}), buildings: [keep], fort: enclose(keep, 0, 36, 200) }
    const battle = createArmyHorde(level, 1)
    assert.ok(battle.spawn({ x: -218, y: 0 }))
    const frame = advance(battle, 200)
    assert.ok(frame.wallHp.includes(0), race)
    assert.ok(frame.hp[0] < keep.maxHp, race)
  }
})

test('Time Stop pauses a defending Lord mid-breath while the summoned Lord keeps attacking', () => {
  const creature = settlementUnit('demons', unit.legendary)
  const level = { ...arena('demons', {}), race: 'demons', buildings: [], spells: new Set(['timeStop']),
    guards: [{ x: 0, y: 0, creature }] }
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: -115, y: 0 }))
  const before = advance(battle, 40)
  const hp = battle.inspect(before.troopIds[0]).hp
  assert.ok(hp < creature.body.maxHp)
  assert.ok(battle.cast('timeStop', { x: 0, y: 0 }))
  const after = advance(battle, 45)
  assert.equal(battle.inspect(after.troopIds[0]).hp, hp)
  assert.equal(after.guards[0].attackTick, before.guards[0].attackTick)
  assert.ok(after.guards[0].hp < before.guards[0].hp)
})

test('a rush of nearby deaths triggers one bounded gate and harvest, even across a reload', () => {
  const level = arena('demons', { 'demons.legendary.gates': 1, 'demons.legendary.hellfire': 1, 'demons.legendary.fissures': 1 })
  const creature = settlementUnit('humans', unit.worker)
  level.buildings = [{ kind: 'hut', maxHp: 1200, x: 200, y: 100 }]
  level.guards = Array.from({ length: 14 }, (_, i) => ({ x: 60 + Math.floor(i / 3) * 12, y: (i % 3 - 1) * 12, creature }))
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: 0, y: 0 }))
  const frame = advance(battle, 21)
  assert.equal(frame.colossi.filter(effect => effect.kind === 'harvest').length, 1)
  assert.equal(frame.colossi.filter(effect => effect.kind === 'infernalGate').length, 1)
  const resumed = createArmyHorde(level, 2)
  resumed.restore(structuredClone(battle.save()))
  const after = advance(resumed, 50)
  assert.ok(after.count > 1 && after.count <= 5)
  assert.equal(after.count, advance(battle, 50).count)
  assert.ok(!after.colossi?.some(effect => effect.kind === 'infernalGate'))
})

test('the Lord tramples during recovery on both sides, sparing his own buildings', () => {
  const hut = { kind: 'hut', maxHp: 1200, x: 60, y: 0 }
  const attacker = createArmyHorde({ ...arena('demons', {}), buildings: [hut] }, 1)
  assert.ok(attacker.spawn({ x: 0, y: 0 }))
  const walking = advance(attacker, 65)
  assert.ok(walking.data[0] > 0 && !walking.colossi?.some(effect => effect.kind === 'hellfire'))
  const hit = advance(attacker, 10)
  assert.ok(hit.damage.some(d => d.kind === 'melee' && d.x === hut.x && d.tick > walking.tick))

  const creature = settlementUnit('demons', unit.legendary)
  const defender = createArmyHorde({ ...arena('humans', {}), race: 'demons',
    buildings: [{ ...hut, x: 46, y: 20 }], guards: [{ creature, x: 0, y: 0 }] }, 2)
  defender.select(armySlot('humans', unit.worker))
  assert.ok(defender.spawn({ x: 0, y: 90 }))
  const recovery = advance(defender, 56)
  assert.equal(recovery.count, 0)
  assert.ok(!recovery.colossi?.some(effect => effect.kind === 'hellfire'))
  assert.ok(defender.spawn({ x: 0, y: 52 }))
  const step = advance(defender, 30)
  assert.equal(step.count, 0)
  assert.ok(step.guards[0].y > 0 && step.guards[0].attackTick > recovery.guards[0].attackTick)
  assert.deepEqual(step.hp, [hut.maxHp])
})
