import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { armySlot, unit } from '../src/content/units.ts'
import { generateLevel } from '../src/generation/level.ts'
import { armyFor, impReward } from '../src/progression.ts'
import { createArmyHorde } from '../src/simulation/horde.ts'
import {
  conquestPoints, conversionTicks, kingdomAction, kingdomBlock, kingdomBonuses, kingdomHealth, kingdomLimit,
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
  assert.deepEqual(bonuses, { humans: 3, demons: 1 })
  assert.equal(kingdomLimit(20, bonuses.humans), 80)
  assert.equal(kingdomHealth(10, bonuses.demons), 15)
  assert.equal(conquestPoints(1, []), 2)
  assert.equal(conquestPoints(2, []), 1)
  assert.ok(conquestPoints(2, towns) > conquestPoints(2, []))
  assert.ok(conquestPoints(256, towns) > conquestPoints(2, towns))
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
