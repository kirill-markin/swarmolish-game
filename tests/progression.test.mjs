import assert from 'node:assert/strict'
import test from 'node:test'
import { archer, guard, infantry, resolveGuard, troop } from '../src/content/creatures.ts'
import { effectTicks, troopSpacing } from '../src/world.ts'
import { generateLevel } from '../src/generation/level.ts'
import { armyFor, baseRanks as base, campaign, maxRank, rewardChoices, upgradeIds } from '../src/progression.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { enclose, extent, span } from '../src/fort.ts'

const field = generateLevel(42, 1)

test('starter, locked brushes and first recruit follow the roster even on a debug jump', () => {
  for (const roster of [campaign.roster, [...campaign.roster].reverse()]) {
    const plan = { ...campaign, roster }
    const rewards = new Map()
    const spawn = () => {
      const horde = createHorde({ ...field, ...structuredClone(armyFor(plan, rewards)) }, 1)
      horde.select(roster[1])
      horde.spawn({ x: 120, y: 0 })
      return horde.snapshot().data[5]
    }
    assert.equal(spawn(), roster[0])
    const choices = rewardChoices(plan, 42, 9, rewards)
    assert.deepEqual(choices, [{ kind: 'unit', troop: roster[1] }])
    rewards.set(9, choices[0])
    assert.equal(spawn(), roster[1])
    assert.deepEqual(rewardChoices(plan, 42, 1, rewards).map(r => r.id), ['shieldWall', 'fireArrows'])
  }
})

test('win count opens slots, abilities precede training and each level pays only once', () => {
  const rewards = new Map()
  const total = campaign.roster.length - 1 + campaign.abilities.length + upgradeIds.length * maxRank
  for (let level = 1; level <= total; level++) {
    const choices = rewardChoices(campaign, 42, level, rewards)
    assert.deepEqual(rewardChoices(campaign, 42, level, rewards), choices)
    const army = armyFor(campaign, rewards)
    const remaining = campaign.roster.length - army.roster.length + campaign.abilities.length - army.abilities.size
      + upgradeIds.filter(id => army.upgrades[id] < maxRank).length
    assert.equal(choices.length, Math.min(3, level, remaining))
    assert.equal(new Set(choices.map(r => r.id ?? r.troop)).size, choices.length)
    for (const choice of choices) {
      if (choice.kind === 'ability') assert.ok(!army.abilities.has(choice.id))
      if (choice.kind === 'training') assert.ok(level >= 6 && army.upgrades[choice.id] < maxRank)
    }
    if (level >= 2 && level <= 5) assert.ok(choices.every(r => r.kind === 'ability'))
    if (level >= 6 && army.abilities.size < campaign.abilities.length) {
      assert.ok(choices.some(r => r.kind === 'ability'))
      if (upgradeIds.some(id => army.upgrades[id] < maxRank)) assert.ok(choices.some(r => r.kind === 'training'))
    }
    rewards.set(level, choices.at(-1))
    assert.deepEqual(rewardChoices(campaign, 42, level, rewards), [])
  }
  assert.deepEqual(rewardChoices(campaign, 42, 100, rewards), [])
  assert.deepEqual(rewardChoices(campaign, 42, Number.MAX_SAFE_INTEGER, new Map()), [])
})

test('an archer-only faction never receives infantry abilities or training', () => {
  const plan = { ...campaign, roster: [troop.archer] }
  const rewards = new Map()
  for (let i = 1; i <= 20; i++) {
    const choices = rewardChoices(plan, 42, i, rewards)
    assert.ok(choices.every(r => !['lastBlast', 'shieldWall', 'sappers', 'swords', 'shields'].includes(r.id)))
    if (!choices.length) break
    rewards.set(i, choices[0])
  }
  assert.equal(rewards.size, 3 + 3 * maxRank)
})

function attack(kind, x, ticks, upgrades) {
  const horde = createHorde({ ...field, upgrades }, 1)
  horde.select(kind)
  horde.spawn({ x, y: 0 })
  for (let i = 0; i < ticks; i++) horde.advance()
  return horde.snapshot()
}

test('training affects movement, reach and repeated impacts without changing the base army', () => {
  const army = { ...base, swords: 1, volley: 1, longbows: 1, march: 1 }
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
    assert.deepEqual(horde.snapshot().effects.map(e => e.kind), kind === troop.infantry ? ['shields'] : [])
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

test('shield wall stops one lethal strike, then last blast can win after a wipe', () => {
  const creature = resolveGuard(5, 25, 30)
  const horde = createHorde({
    ...field, buildings: [], guards: [{ x: 0, y: 0, creature }], abilities: new Set(['shieldWall', 'lastBlast']),
  }, 1)
  horde.spawn({ x: 20, y: 0 })
  for (let i = 0; i <= guard.attacks[0].impactTick; i++) horde.advance()
  assert.equal(horde.snapshot().casualties, 0)
  const saved = horde.snapshot()
  assert.deepEqual(saved.effects, [{ kind: 'shieldWall', x: 20, y: 0, tick: saved.tick }])
  assert.equal(saved.deaths.length, 0)
  for (let i = 0; i < guard.attacks[0].ticks; i++) horde.advance()
  assert.equal(horde.snapshot().casualties, 1)
  assert.equal(horde.snapshot().deaths[4], 1)
  assert.deepEqual(horde.snapshot().effects, [])
  assert.ok(horde.cleared)
})

const bow = archer.attacks[0]
const launchTick = bow.impactTick - bow.flightTicks + 1

test('multishot ignites two distinct targets, respects range and keeps burning between shots', () => {
  const buildings = [-90, 90, 190].map(x => ({ x, y: 0, maxHp: 10 }))
  const horde = createHorde({ ...field, buildings, abilities: new Set(['fireArrows', 'multishot']) }, 1)
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 0 })
  for (let i = 0; i < launchTick; i++) horde.advance()
  const { arrows, burning } = horde.snapshot()
  assert.deepEqual(burning, [0, 0, 0])
  assert.equal(arrows.length, 2)
  assert.ok(arrows.every(shot => shot.flaming))
  for (let i = 0; i < bow.flightTicks; i++) horde.advance()
  assert.deepEqual(horde.snapshot().hp, [9, 9, 10])
  for (let i = 0; i < 20; i++) horde.advance()
  assert.deepEqual(horde.snapshot().hp, [5, 5, 10])
})

test('a volley only lights arrows bound for buildings and skips targets inside minimum range', () => {
  function volley(x, abilities) {
    const buildings = [{ x, y: 0, maxHp: 10 }]
    const guards = [{ x: -78, y: 0, creature: guard }]
    const horde = createHorde({ ...field, buildings, guards, abilities: new Set(abilities) }, 1)
    horde.select(troop.archer)
    horde.spawn({ x: 0, y: 0 })
    for (let t = 0; t < launchTick; t++) horde.advance()
    return horde.snapshot().arrows.map(({ target, flaming }) => [target, flaming]).sort()
  }
  assert.deepEqual(volley(90, ['multishot']), [[0, false], [1, false]])
  assert.deepEqual(volley(90, ['multishot', 'fireArrows']), [[0, true], [1, false]])
  assert.deepEqual(volley(60, ['multishot', 'fireArrows']), [[1, false]])
})

test('sappers collapse only the neighboring sections on the same face', () => {
  const fort = enclose(field.buildings[0], 0, span, 1)
  const horde = createHorde({ ...field, fort, abilities: new Set(['sappers']) }, 1)
  horde.spawn({ x: -extent - 11, y: 0 })
  const [sword] = infantry.attacks
  for (let i = 0; i < sword.impactTick + 3 * sword.ticks; i++) horde.advance()
  assert.equal(Math.min(...horde.snapshot().wallHp), 0.25)
  horde.advance()
  const { wallHp, effects } = horde.snapshot()
  const breach = fort.walls.filter((_, i) => !wallHp[i])
  assert.deepEqual(breach.map(w => w.y), [-span, 0, span])
  assert.ok(breach.every(w => w.x === -extent))
  assert.deepEqual(effects.map(e => [e.kind, e.y]), [['sappers', -span], ['sappers', span]])
})

test('reserves mark only successful flank spawns and expire even when the brush stops', () => {
  const level = { ...field, abilities: new Set(['reserves']) }
  const horde = createHorde(level, 1)
  const stroke = createStroke(horde.spawn, level)
  horde.spawn({ x: -troopSpacing, y: 100 })
  stroke.sample({ type: 'down', x: 0, y: 100 })
  for (let i = 0; i < 16; i++) stroke.hold()
  const frame = horde.snapshot()
  assert.equal(frame.count, 3)
  assert.deepEqual(frame.effects, [{ kind: 'reserves', x: troopSpacing, y: 100, tick: 0 }])
  stroke.stop()
  for (let i = 0; i < effectTicks; i++) horde.advance()
  assert.deepEqual(horde.snapshot().effects, [])
  assert.equal(frame.effects.length, 1)
})

test('reserves widen a stationary stroke in stages and reset on movement and release', () => {
  const level = { ...field, abilities: new Set(['reserves']) }
  const points = []
  const stroke = createStroke(p => points.push(p.x), level)
  stroke.sample({ type: 'down', x: 0, y: 100 })
  for (let tick = 1; tick <= 30; tick++) {
    points.length = 0
    stroke.hold()
    assert.equal(new Set(points).size, 1 + 2 * Math.floor(tick / 15))
  }
  stroke.sample({ type: 'move', x: 1, y: 100 })
  points.length = 0
  stroke.hold()
  stroke.sample({ type: 'up', x: 1, y: 100 })
  stroke.hold()
  assert.deepEqual(points, [1])
})
