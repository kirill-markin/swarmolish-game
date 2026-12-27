import assert from 'node:assert/strict'
import test from 'node:test'
import { guard, resolveGuard, troop } from '../src/content/creatures.ts'
import { generateLevel } from '../src/generation/level.ts'
import { maxRank, ranksFor, rewardChoices, upgradeIds } from '../src/progression.ts'
import { createHorde } from '../src/simulation/horde.ts'

test('replays keep offers stable, each level pays once and maxed ranks leave the pool', () => {
  const rewards = new Map()
  for (let level = 1; level <= upgradeIds.length * maxRank; level++) {
    const choices = rewardChoices(42, level, rewards)
    assert.deepEqual(rewardChoices(42, level, rewards), choices)
    const ranks = ranksFor(rewards)
    const available = upgradeIds.filter(id => ranks[id] < maxRank)
    assert.equal(choices.length, Math.min(3, available.length))
    assert.equal(new Set(choices).size, choices.length)
    assert.ok(choices.every(id => available.includes(id)))
    rewards.set(level, choices[0])
    assert.deepEqual(rewardChoices(42, level, rewards), [])
  }
  assert.deepEqual(rewardChoices(42, 100, rewards), [])
  assert.deepEqual(rewardChoices(42, Number.MAX_SAFE_INTEGER, new Map()), [])
})

const field = generateLevel(42, 1)
const base = ranksFor(new Map())

function attack(kind, x, ticks, upgrades) {
  const horde = createHorde({ ...field, upgrades }, 1)
  horde.select(kind)
  horde.spawn({ x, y: 0 })
  for (let i = 0; i < ticks; i++) horde.advance()
  return horde.snapshot()
}

test('training affects movement, reach and repeated impacts without changing the base army', () => {
  const army = ranksFor(new Map([[1, 'swords'], [2, 'volley'], [3, 'longbows'], [4, 'march']]))
  assert.equal(attack(troop.infantry, 49, 29, army).hits, 2)
  assert.equal(attack(troop.infantry, 49, 29, base).hits, 1)
  assert.equal(attack(troop.archer, 110, 60, army).hits, 2)
  assert.equal(attack(troop.archer, 110, 60, base).hits, 1)
  assert.equal(attack(troop.archer, 125, 1, army).data[0], 125)
  assert.ok(attack(troop.archer, 125, 1, base).data[0] < 125)
  for (const kind of [troop.archer, troop.infantry]) {
    assert.ok(attack(kind, 180, 1, army).data[0] < attack(kind, 180, 1, base).data[0])
  }
})

test('shields block a share of incoming hits only for infantry', () => {
  // Cover both starting positions even after the archers back away during windup.
  const creature = resolveGuard(guard.body.maxHp, guard.attacks[0].damage, 36)
  const level = { ...field, buildings: [], guards: [{ x: 0, y: 0, creature }], upgrades: { ...base, shields: maxRank } }
  for (const kind of [troop.infantry, troop.archer]) {
    const horde = createHorde(level, 2)
    horde.select(kind)
    for (const x of [-20, 20]) horde.spawn({ x, y: 0 })
    for (let i = 0; i <= guard.attacks[0].impactTick; i++) horde.advance()
    assert.equal(horde.snapshot().count, kind === troop.infantry ? 1 : 0)
  }
})

test('longbows increase siege range but leave guard engagement unchanged', () => {
  const upgrades = { ...base, longbows: maxRank }
  assert.equal(attack(troop.archer, 150, 1, upgrades).data[0], 150)
  function engage(ranks) {
    const guards = [{ x: 0, y: 0, creature: guard }]
    const horde = createHorde({ ...field, buildings: [], guards, upgrades: ranks }, 3)
    horde.select(troop.archer)
    horde.spawn({ x: guard.behavior.aggro + 1, y: 0 })
    for (let i = 0; i < 60; i++) horde.advance()
    return horde.snapshot()
  }
  const trained = engage(upgrades)
  assert.ok(trained.guards[0].x > 0)
  assert.ok(trained.hits > 0)
  assert.deepEqual(trained, engage(base))
})
