import assert from 'node:assert/strict'
import test from 'node:test'
import { archer, guard, infantry, resolveGuard, troop } from '../src/content/creatures.ts'
import { effectTicks, stepMs, troopSpacing } from '../src/world.ts'
import { generateLevel } from '../src/generation/level.ts'
import { armyFor, baseRanks as base, cooldown, duration, maxRank, plans, upgradeTree } from '../src/progression.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { enclose, extent, span } from '../src/fort.ts'

const field = { ...generateLevel(42, 1), terrain: undefined, buildings: [{ x: 0, y: 0, maxHp: 600 }] }

function available(node) {
  return [...(node.available ? [node.reward] : []), ...node.children.flatMap(available)]
}

test('even a debug jump starts with infantry and requires recruiting archers in the tree', () => {
  for (const plan of Object.values(plans)) {
    const rewards = []
    const spawn = () => {
      const horde = createHorde({ ...field, ...structuredClone(armyFor(plan, rewards)) }, 1)
      horde.select(troop.archer)
      horde.spawn({ x: 120, y: 0 })
      return horde.snapshot().data[5]
    }
    assert.equal(spawn(), troop.infantry)
    const choices = available(upgradeTree(plan, rewards, 1))
    assert.deepEqual(choices, [{ kind: 'unit', troop: troop.archer }])
    rewards.push(choices[0])
    assert.equal(spawn(), troop.archer)
    assert.deepEqual(available(upgradeTree(plan, rewards, 0)), [])
  }
})

test('the same army opens different paths and a single rank unlocks the next skill', () => {
  const rewards = [plans.humans.root.reward]
  const paths = plan => available(upgradeTree(plan, rewards, 1)).map(r => r.id)
  assert.deepEqual(paths(plans.humans), ['shieldWall', 'fireArrows', 'reserves', 'haste'])
  assert.deepEqual(paths(plans.demons), ['lastBlast', 'multishot', 'march', 'fury'])
  rewards.push({ kind: 'ability', id: 'fireArrows' })
  assert.ok(paths(plans.humans).includes('volley'))
  assert.ok(!paths(plans.humans).includes('multishot'))
  rewards.push({ kind: 'training', id: 'volley' })
  assert.deepEqual(paths(plans.humans), ['shieldWall', 'volley', 'multishot', 'longbows', 'reserves', 'haste'])
})

test('both trees can be completed without duplicate skills or excessive ranks', () => {
  for (const plan of Object.values(plans)) {
    const rewards = []
    for (let count = 0; count < 36; count++) {
      const choices = available(upgradeTree(plan, rewards, 1))
      assert.ok(choices.length)
      rewards.push(choices.at(-1))
    }
    const army = armyFor(plan, rewards)
    assert.equal(army.abilities.size, 8)
    assert.equal(army.spells.size, 2)
    assert.ok(Object.values(army.upgrades).every(rank => rank === maxRank))
    assert.deepEqual(available(upgradeTree(plan, rewards, 1)), [])
  }
})

test('casting requires a learned spell and respects duration, cooldown and battle reset', () => {
  const level = { ...field, spells: new Set(['fury']), abilities: new Set(['siegecraft']) }
  const horde = createHorde(level, 1)
  horde.spawn({ x: 49, y: 0 })
  horde.cast('aegis')
  horde.cast('fury')
  const advanceTo = tick => {
    for (let i = horde.snapshot().tick; i < tick; i++) horde.advance()
    return horde.snapshot()
  }
  const first = advanceTo(duration * 1000 / stepMs)
  assert.equal(first.hp[0], 600 - 12 * first.hits)
  horde.cast('fury')
  const second = advanceTo(180)
  assert.deepEqual(second.castAt, { fury: 0 })
  assert.ok(second.hits > first.hits)
  assert.equal(second.hp[0], first.hp[0] - 6 * (second.hits - first.hits))
  const ready = Math.round(cooldown * 1000 / stepMs)
  advanceTo(ready)
  horde.cast('fury')
  assert.deepEqual(horde.snapshot().castAt, { fury: ready })
  assert.deepEqual(createHorde(level, 2).snapshot().castAt, {})
})

test('haste speeds the charge and aegis protects troops during a guard strike', () => {
  const level = { ...field, buildings: [], guards: [{ x: 0, y: 0, creature: guard }], spells: new Set(['aegis', 'haste']) }
  const horde = createHorde(level, 1)
  horde.spawn({ x: 20, y: 0 })
  horde.spawn({ x: 150, y: 0 })
  horde.cast('haste')
  horde.cast('aegis')
  horde.advance()
  assert.ok(horde.snapshot().data[6] < 150 - infantry.body.speed)
  for (let i = 0; i < guard.attacks[0].impactTick; i++) horde.advance()
  assert.equal(horde.snapshot().casualties, 0)
  assert.equal(horde.snapshot().impacts.slam, 1)
  assert.ok(horde.snapshot().damage.every(hit => hit.kind !== 'incoming'))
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
  const level = { ...field, buildings: [], guards: [{ x: 0, y: 0, creature: guard }], upgrades: { ...base, shields: maxRank } }
  for (const kind of [troop.infantry, troop.archer]) {
    const horde = createHorde(level, 2)
    horde.select(kind)
    for (const y of [-5, 5]) horde.spawn({ x: 20, y })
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
  const creature = resolveGuard(20, 100, 30)
  const horde = createHorde({
    ...field, buildings: [], guards: [{ x: 0, y: 0, creature }], abilities: new Set(['shieldWall', 'lastBlast']),
  }, 1)
  horde.spawn({ x: 20, y: 0 })
  for (let i = 0; i <= guard.attacks[0].impactTick; i++) horde.advance()
  assert.equal(horde.snapshot().casualties, 0)
  const saved = horde.snapshot()
  assert.deepEqual(saved.effects, [{ kind: 'shieldWall', x: 20, y: 0, tick: saved.tick }])
  assert.equal(saved.deaths.length, 0)
  assert.equal(saved.damage.find(hit => hit.kind === 'incoming').amount, 36)
  for (let i = 0; i < guard.attacks[0].ticks; i++) horde.advance()
  const final = horde.snapshot()
  assert.equal(final.casualties, 1)
  assert.equal(final.deaths[4], 1)
  assert.deepEqual(final.damage.filter(hit => hit.tick === final.tick).map(hit => [hit.kind, hit.amount]),
    [['incoming', 4], ['blast', 8]])
  assert.deepEqual(final.effects, [])
  assert.ok(horde.cleared)
})

const bow = archer.attacks[0]
const launchTick = bow.impactTick - bow.flightTicks + 1

test('multishot ignites two distinct targets, respects range and keeps burning between shots', () => {
  const buildings = [-90, 90, 190].map(x => ({ x, y: 0, maxHp: 40, material: 'wood' }))
  const horde = createHorde({ ...field, buildings, abilities: new Set(['fireArrows', 'multishot']) }, 1)
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 0 })
  for (let i = 0; i < launchTick; i++) horde.advance()
  const { arrows, burning } = horde.snapshot()
  assert.deepEqual(burning, [0, 0, 0])
  assert.equal(arrows.length, 2)
  assert.ok(arrows.every(shot => shot.flaming))
  for (let i = 0; i < bow.flightTicks; i++) horde.advance()
  assert.deepEqual(horde.snapshot().hp, [36, 36, 40])
  assert.deepEqual(horde.snapshot().damage.map(hit => [hit.x, hit.y, hit.amount]), arrows.map(a => [a.toX, a.toY, 4]))
  for (let i = 0; i < 20; i++) horde.advance()
  assert.deepEqual(horde.snapshot().hp, [20, 20, 40])
  assert.deepEqual(horde.snapshot().damage.map(hit => [hit.kind, hit.x, hit.amount]),
    [['fire', -90, 8], ['fire', 90, 8], ['fire', -90, 8], ['fire', 90, 8]])
})

test('a single arrow sustains wood fire and leaves only a brief burn on masonry', () => {
  for (const [material, duration, damage] of [['wood', 60, 48], ['brick', 20, 4], ['stone', 10, 1], [undefined, 10, 1]]) {
    const buildings = [{ x: 90, y: 0, maxHp: 200, material }]
    const horde = createHorde({ ...field, buildings, abilities: new Set(['fireArrows']) }, 1)
    horde.select(troop.archer)
    horde.spawn({ x: 0, y: 0 })
    for (let t = 0; t < launchTick; t++) horde.advance()
    horde.erase({ x: 0, y: 0 })
    for (let t = 0; t < bow.flightTicks; t++) horde.advance()
    assert.deepEqual(horde.snapshot().burning, [duration])
    assert.deepEqual(horde.snapshot().hp, [200 - bow.damage])
    for (let t = 0; t <= duration; t++) horde.advance()
    assert.deepEqual(horde.snapshot().burning, [0])
    assert.deepEqual(horde.snapshot().hp, [200 - bow.damage - damage])
    for (let t = 0; t < 60; t++) horde.advance()
    assert.deepEqual(horde.snapshot().hp, [200 - bow.damage - damage])
  }
})

test('a second arrow refreshes duration without shifting the fire pulses', () => {
  const buildings = [{ x: 90, y: 0, maxHp: 200, kind: 'hut' }]
  const horde = createHorde({ ...field, buildings, abilities: new Set(['fireArrows']) }, 1)
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 0 })
  const impacts = [], pulses = []
  for (let t = 0; t < launchTick + bow.flightTicks + bow.ticks + 61; t++) {
    horde.advance()
    const { tick, damage, burning } = horde.snapshot()
    if (damage.some(hit => hit.tick === tick && hit.kind === 'arrow')) {
      impacts.push(tick)
      assert.deepEqual(burning, [60])
      if (impacts.length === 2) horde.erase({ x: 0, y: 0 })
    }
    if (damage.some(hit => hit.tick === tick && hit.kind === 'fire')) pulses.push(tick)
  }
  assert.equal(impacts.length, 2)
  assert.equal(impacts[1] - impacts[0], bow.ticks)
  assert.deepEqual(pulses, Array.from({ length: 10 }, (_, i) => impacts[0] + (i + 1) * 10))
  assert.deepEqual(horde.snapshot().burning, [0])
})

test('a Fury volley applies Deadeye to guards and Siegecraft to buildings', () => {
  const buildings = [{ x: 90, y: 0, maxHp: 40 }]
  const guards = [{ x: -78, y: 0, creature: guard }]
  const abilities = new Set(['multishot', 'deadeye', 'siegecraft'])
  const horde = createHorde({ ...field, buildings, guards, abilities, spells: new Set(['fury']) }, 1)
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 0 })
  horde.cast('fury')
  for (let i = 0; i <= bow.impactTick; i++) horde.advance()
  const frame = horde.snapshot()
  assert.equal(frame.hp[0], 28)
  assert.equal(frame.guards[0].hp, guard.body.maxHp - 16)
  assert.deepEqual(frame.damage.map(hit => hit.amount).sort(), [12, 16])
})

test('a volley only lights arrows bound for buildings and skips targets inside minimum range', () => {
  function volley(x, abilities) {
    const buildings = [{ x, y: 0, maxHp: 40 }]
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
  const fort = enclose(field.buildings[0], 0, span, 4)
  const horde = createHorde({ ...field, fort, abilities: new Set(['sappers']) }, 1)
  horde.spawn({ x: -extent - 11, y: 0 })
  const [sword] = infantry.attacks
  for (let i = 0; i < sword.impactTick + 3 * sword.ticks; i++) horde.advance()
  assert.equal(Math.min(...horde.snapshot().wallHp), 1)
  horde.advance()
  const { wallHp, effects, damage } = horde.snapshot()
  assert.deepEqual(damage.map(hit => [hit.kind, hit.amount]), [['melee', 1], ['sappers', 4], ['sappers', 4]])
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
