import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { armor } from '../src/content/armor.ts'
import { resolveDamage } from '../src/content/matchups.ts'
import { materialFor, materialId } from '../src/content/materials.ts'
import { armySlot, unit, unitFor } from '../src/content/units.ts'
import { townCapacity } from '../src/generation/town.ts'
import { generateLevel } from '../src/generation/level.ts'
import { armyFor, impReward, trainUnit } from '../src/progression.ts'
import { townOffer, townPreview } from '../src/town-offer.ts'
import { createArmyHorde } from '../src/simulation/horde.ts'
import {
  conquestPoints, conversionTicks, kingdomAction, kingdomBlock, kingdomBonuses, kingdomHealth, kingdomLimit, updateTown,
} from '../src/kingdom.ts'

test('only a nearby wizard can found, grow and convert a town, with cooldown and capacity enforced', () => {
  const state = {
    towns: [], points: 2, tick: 0, conversionReady: 0, abilities: new Set(['raiseSettlement', 'transfiguration', 'teleport']),
    races: ['demons'], nearby: new Set([0]), capacity: 4,
  }
  const raise = { kind: 'raise', id: 0, race: 'demons' }
  assert.equal(kingdomBlock(raise, { ...state, abilities: new Set() }), 'spell')
  assert.equal(kingdomBlock(raise, { ...state, points: 0 }), 'points')
  assert.equal(kingdomBlock({ ...raise, race: 'humans' }, state), 'faction')
  for (const [level, cost] of [[1, 1], [2, 1], [4, 2]]) {
    const result = kingdomAction(raise, state)
    assert.deepEqual(result, { kind: 'raise', town: { id: 0, race: 'demons', level }, cost })
    state.towns = [result.town]
  }
  assert.equal(kingdomBlock(raise, state), 'cap')
  state.races.push('humans')
  const convert = { kind: 'convert', id: 0, race: 'humans' }
  const born = kingdomAction(convert, { ...state, points: 0 })
  assert.deepEqual(born, { kind: 'convert', town: { id: 0, race: 'humans', level: 4 }, cost: 0 })
  const changed = { ...state, towns: [born.town], conversionReady: conversionTicks }
  const revert = { kind: 'convert', id: 0, race: 'demons' }
  assert.equal(kingdomBlock(revert, changed), 'cooldown')
  assert.equal(kingdomAction(revert, { ...changed, tick: conversionTicks }).town.race, 'demons')
  const teleport = { kind: 'teleport', id: 0 }
  assert.equal(kingdomBlock(teleport, changed), 'origin')
  const remote = { ...changed, towns: [born.town, { id: 1, race: 'demons', level: 1 }], nearby: new Set([1]) }
  assert.deepEqual(kingdomAction(teleport, remote), teleport)
  assert.equal(kingdomBlock(revert, remote), 'distance')
})

test('towns contribute independently to faction strength and improve rewards on the next conquest', () => {
  const towns = [{ id: 0, race: 'humans', level: 2 }, { id: 1, race: 'humans', level: 1 }, { id: 2, race: 'demons', level: 1 }]
  const bonuses = kingdomBonuses(towns)
  assert.deepEqual(bonuses, { humans: { limit: 3, health: 3, damage: 3 }, demons: { limit: 1, health: 1, damage: 1 } })
  assert.equal(kingdomLimit(20, bonuses.humans.limit), 80)
  assert.equal(kingdomHealth(10, bonuses.demons.health), 15)
  assert.equal(conquestPoints(1, towns), 2)
  assert.equal(conquestPoints(2, towns), 1)
  assert.equal(conquestPoints(16, towns), 4)
  assert.equal(conquestPoints(256, towns), 23)
})

test('assaults reward large settlements and legendary destruction caps the base before adding development', () => {
  const levels = [2, 4, 5, 6, 8, 11, 12, 16, 32, 64, 128, 256, 512, 1024, 1110]
  assert.deepEqual(levels.map(level => conquestPoints(level, [], 'assault')),
    [1, 1, 1, 2, 2, 2, 3, 3, 5, 8, 16, 21, 32, 48, 48])
  const towns = [{ id: 0, race: 'humans', level: 32, capital: true }, { id: 1, race: 'demons', level: 4 }]
  assert.equal(conquestPoints(4, towns, 'legendary'), 1)
  assert.equal(conquestPoints(512, towns, 'assault'), 42)
  assert.equal(conquestPoints(512, towns, 'legendary'), 24)
  assert.equal(conquestPoints(1024, towns, 'legendary'), 33)
})

test('doubling a settlement doubles its combat bonuses without overcoming immunities', () => {
  const stone = materialFor(materialId.stone)
  const ranks = { 'demons.worker.damage': 1, 'humans.medic.healing': 1 }
  const imp = trainUnit(unitFor('demons', unit.worker), ranks)
  const medic = trainUnit(unitFor('humans', unit.medic), ranks)
  const ram = unitFor('humans', unit.engineer)
  for (const level of [10, 20, 40]) {
    const bonuses = kingdomBonuses([{ id: 1, race: 'demons', ally: 'humans', level }])
    const claws = trainUnit(unitFor('demons', unit.worker), ranks, bonuses).powers[0]
    const breach = trainUnit(ram, undefined, bonuses).powers[0]
    const heal = trainUnit(unitFor('humans', unit.medic), ranks, bonuses).powers[0]
    assert.equal(claws.damage, imp.powers[0].damage * (1 + level / 10))
    assert.equal(resolveDamage(claws, { material: stone, armor: 0 }), 0)
    assert.equal(resolveDamage(breach, 0), 0)
    assert.equal(resolveDamage(breach, { wall: stone, armor: armor.wall }), 300 * (1 + level / 10))
    assert.equal(heal.amount, medic.powers[0].amount * (1 + level / 2))
  }
})

test('a human town boosts mixed-army humans and trains friendly guards without affecting enemy guards', () => {
  const town = { id: 1, race: 'humans', level: 1 }
  const archer = armySlot(town.race, unit.archer)
  const catapult = armySlot(town.race, unit.flier)
  const judge = armySlot(town.race, unit.legendary)
  const rewards = [
    impReward,
    ...[archer, catapult, judge, unit.archer].map(troop => ({ kind: 'unit', troop })),
    { kind: 'training', id: 'humans.archer.limit.1' },
    { kind: 'training', id: 'humans.archer.range.1' },
  ]
  const army = armyFor(rewards, [town])
  const creature = settlementUnit('humans', unit.archer)
  const field = { ...generateLevel(41, 1), ...army, guards: [{ x: 100, y: 0, creature }] }
  const district = createArmyHorde({ ...field, town }, 1)
  const friendly = district.snapshot()
  const { player, settlement } = friendly.unitSpecs
  assert.equal(player[archer].summonLimit, 200)
  assert.equal(player[catapult].summonLimit, 2)
  assert.equal(player[judge].summonLimit, 1)
  assert.equal(player[unit.worker].summonLimit, undefined)
  assert.equal(player[unit.archer].summonLimit, 40)
  assert.ok(player[archer].body.maxHp > creature.body.maxHp)
  assert.equal(friendly.guards[0].hp, player[archer].body.maxHp)
  assert.deepEqual(settlement[0].powers, player[archer].powers)
  assert.equal(settlement[0].powers[0].trigger, 150)
  assert.deepEqual(createArmyHorde(field, 2).snapshot().unitSpecs.settlement[0], creature)

  const stronger = armyFor(rewards, [town, { ...town, id: 2 }])
  const resumed = createArmyHorde({ ...field, town, ...stronger }, 3)
  resumed.restore(district.save())
  const frame = resumed.snapshot()
  assert.ok(frame.guards[0].hp > friendly.guards[0].hp)
  assert.equal(frame.guards[0].hp, frame.unitSpecs.player[archer].body.maxHp)
})

test('the wizard can rebuild, ally, convert and relocate a capital from afar while terrain still limits its growth', () => {
  const abilities = new Set(['raiseSettlement', 'transfiguration', 'teleport', 'omnipresence', 'instantTransfiguration',
    'returnHome', 'greatArchitect', 'reconstruction', 'prosperity', 'capital', 'alliance', 'metropolis'])
  const state = {
    towns: [], points: 2, tick: 0, conversionReady: conversionTicks, abilities,
    races: ['humans', 'demons'], nearby: new Set(), capacity: 16, originalLevel: 11,
  }
  const raise = { kind: 'raise', id: 2, race: 'humans' }
  assert.deepEqual(townOffer('raiseSettlement', state, 2).actions, [raise, { ...raise, race: 'demons' }])
  assert.equal(townPreview('teleport', state, 2).valid, false)
  const village = kingdomAction(raise, state).town
  assert.equal(village.level, 5)
  state.towns = [village]
  assert.deepEqual(townOffer('raiseSettlement', state, 2).actions, [raise])
  assert.deepEqual(townOffer('alliance', state, 2).actions, [{ kind: 'ally', id: 2, race: 'demons' }])
  assert.equal(townPreview('raiseSettlement', { ...state, points: 1 }, 2).valid, false)
  const city = kingdomAction(raise, state)
  assert.equal(city.town.level, 16)
  assert.equal(city.cost, 2)
  state.towns = [city.town]
  assert.equal(kingdomBlock({ kind: 'ally', id: 2, race: 'humans' }, state), 'faction')
  state.towns = [kingdomAction({ kind: 'ally', id: 2, race: 'demons' }, state).town]
  state.towns = [kingdomAction({ kind: 'capital', id: 2 }, state).town]
  const capital = kingdomAction({ kind: 'convert', id: 2, race: 'demons' }, state).town
  assert.deepEqual(capital, { ...city.town, capital: true, ally: 'humans', race: 'demons' })
  const site = { footprint: { scale: 'village' }, capitalPotential: 32, town: capital }
  assert.equal(townCapacity(site), 16)
  assert.equal(townCapacity(site, abilities), 32)
  assert.equal(townCapacity({ ...site, cliff: true }, abilities), 16)
  const journey = { kind: 'teleport', id: 2 }
  assert.deepEqual(kingdomAction(journey, state), journey)
  const towns = updateTown([{ ...capital, level: 32 }], { id: 1, level: 1, race: 'humans', capital: true })
  assert.equal(towns.filter(town => town.capital).length, 1)
  assert.equal(townCapacity({ ...site, town: towns[0] }, abilities), 32)
  const rewards = [impReward, { kind: 'ability', id: 'militaryEmpire' }]
  const army = armyFor(rewards, [capital])
  assert.deepEqual(army.bonuses.humans, { limit: 96, health: 48, damage: 48 })
  assert.deepEqual(army.bonuses.humans, army.bonuses.demons)
  const trained = armyFor([...rewards, { kind: 'ability', id: 'blessedLands' }], [capital])
  assert.deepEqual(trained.bonuses.demons, { limit: 96, health: 96, damage: 48 })
})
