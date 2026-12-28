import assert from 'node:assert/strict'
import test from 'node:test'
import { archer, guard, infantry, resolveGuard, troop } from '../src/content/creatures.ts'
import { unit, unitCatalogs, unitFor } from '../src/content/units.ts'
import { effectTicks, stepMs, stride, troopSpacing } from '../src/world.ts'
import { generateLevel } from '../src/generation/level.ts'
import { armyFor, baseRanks as base, cooldown, duration, maxRank, plans, upgradeTree } from '../src/progression.ts'
import { prepareArmy } from '../src/upgrade-draft.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { enclose, extent, span } from '../src/fort.ts'

const field = { ...generateLevel(42, 1), terrain: undefined, buildings: [{ x: 0, y: 0, material: 'wood', maxHp: 600 }] }

function available(node) {
  return [...(node.available ? [node.reward] : []), ...node.children.flatMap(available)]
}

const recruit = troop => ({ kind: 'unit', troop })

test('faction starters are freely drawn and the first purchase unlocks the real frontline and bow units', () => {
  for (const plan of Object.values(plans)) {
    const melee = recruit(unit.infantry)
    const ranged = recruit(unit.archer)
    const spawn = (rewards, kind) => {
      const load = structuredClone(armyFor(plan, rewards))
      const horde = createHorde({ ...field, ...load }, 1)
      horde.select(kind)
      horde.spawn({ x: 120, y: 0 })
      const frame = horde.snapshot()
      const id = frame.data[5]
      assert.equal(frame.unitSpecs.player[id].name, unitFor(plan.race, id).name)
      return id
    }
    assert.equal(spawn([], unit.archer), unit.worker)
    assert.deepEqual(available(upgradeTree(plan, [], 2)), [melee])
    const { selected, remaining } = prepareArmy(plan, [], 2, [melee, ranged])
    assert.deepEqual(selected, [melee, ranged])
    assert.equal(remaining, 0)
    for (const { troop } of selected) assert.equal(spawn(selected, troop), troop)
    assert.deepEqual(available(upgradeTree(plan, selected, 0)), [])
  }
})

test('the factions teach different skills and one training rank unlocks the next skill', () => {
  const recruits = [recruit(unit.infantry), recruit(unit.archer)]
  const paths = (plan, rewards) => available(upgradeTree(plan, rewards, 1))
    .filter(reward => reward.kind !== 'unit').map(reward => reward.id)
  assert.deepEqual(paths(plans.humans, recruits), ['shieldWall', 'fireArrows', 'reserves', 'haste'])
  assert.deepEqual(paths(plans.demons, recruits), ['lastBlast', 'multishot', 'march', 'fury'])
  const rewards = [...recruits, { kind: 'ability', id: 'fireArrows' }]
  assert.ok(paths(plans.humans, rewards).includes('volley'))
  assert.ok(!paths(plans.humans, rewards).includes('multishot'))
  rewards.push({ kind: 'training', id: 'volley' })
  assert.deepEqual(paths(plans.humans, rewards), ['shieldWall', 'volley', 'multishot', 'longbows', 'reserves', 'haste'])
})

test('all 15 troops can be bought and drawn without replacing earlier ranks', () => {
  for (const plan of Object.values(plans)) {
    let rewards = []
    const purchases = plan.catalog.order.length - 1 + 8 + 2 + Object.keys(base).length * maxRank
    for (let count = 0; count < purchases; count++) {
      const choices = available(upgradeTree(plan, rewards, 1))
      assert.ok(choices.length)
      for (const reward of choices) {
        if (reward.kind !== 'unit') continue
        const { requires } = unitFor(plan.race, reward.troop)
        if (requires !== null) assert.ok(armyFor(plan, rewards).roster.includes(requires))
      }
      const next = prepareArmy(plan, rewards, 1, [choices.at(-1)])
      assert.equal(next.remaining, 0)
      rewards = next.draft
    }
    const army = armyFor(plan, rewards)
    assert.deepEqual(army.roster, plan.catalog.order.map(({ slot }) => slot))
    assert.equal(army.abilities.size, 8)
    assert.equal(army.spells.size, 2)
    assert.ok(Object.values(army.upgrades).every(rank => rank === maxRank))
    assert.deepEqual(available(upgradeTree(plan, rewards, 1)), [])
    const horde = createHorde({ ...field, ...army }, 1)
    army.roster.forEach((id, i) => {
      horde.select(id)
      horde.spawn({ x: 120 + 50 * (i % 3), y: 50 * (Math.floor(i / 3) - 2) })
    })
    const { data, count } = horde.snapshot()
    assert.equal(count, plan.catalog.order.length)
    assert.deepEqual(Array.from({ length: count }, (_, i) => data[i * stride + 5]), plan.catalog.order.map(({ slot }) => slot))
  }
})

test('rare cooldowns follow each troop through strokes, switching tools, erasing and replay', () => {
  const roster = [unit.worker, unit.greatsword, unit.greatswordVeteran, unit.legendary]
  for (const playerRace of Object.keys(plans)) {
    const level = { ...field, playerRace, roster, buildings: [{ ...field.buildings[0], maxHp: 1e6 }] }
    const horde = createHorde(level, 1)
    const stroke = createStroke(horde.spawn, level)
    function strokeAt(type, x, y = 0) { stroke.sample({ type, x, y }) }
    horde.select(unit.greatsword)
    strokeAt('down', 0)
    assert.deepEqual(horde.snapshot().spawnReadyAt, {})
    strokeAt('move', 220)
    const ready = unitFor(playerRace, unit.greatsword).spawnCooldownTicks
    const spawned = horde.snapshot()
    assert.equal(spawned.count, 1)
    assert.deepEqual(spawned.spawnReadyAt, { [unit.greatsword]: ready })
    stroke.stop()
    horde.erase({ x: spawned.data[0], y: spawned.data[1] })
    strokeAt('down', -180)
    assert.equal(horde.snapshot().count, 0)

    horde.select(unit.greatswordVeteran)
    stroke.hold()
    horde.select(unit.legendary)
    strokeAt('down', 180)
    horde.select(unit.worker)
    strokeAt('down', -180, -80)
    strokeAt('up', 180, -80)
    assert.ok(horde.snapshot().count > 30)
    assert.deepEqual(horde.snapshot().spawnReadyAt, {
      [unit.greatsword]: ready,
      [unit.greatswordVeteran]: unitFor(playerRace, unit.greatswordVeteran).spawnCooldownTicks,
      [unit.legendary]: unitFor(playerRace, unit.legendary).spawnCooldownTicks,
    })

    horde.select(unit.greatsword)
    for (let i = 0; i < ready - 1; i++) horde.advance()
    const point = { x: 0, y: 150 }
    horde.spawn(point)
    assert.equal(horde.snapshot().spawnReadyAt[unit.greatsword], ready)
    horde.advance()
    horde.spawn(point)
    assert.equal(horde.snapshot().spawnReadyAt[unit.greatsword], 2 * ready)

    const replay = createHorde(level, 2)
    replay.select(unit.greatsword)
    assert.deepEqual(replay.snapshot().spawnReadyAt, {})
    replay.spawn(point)
    assert.equal(replay.snapshot().spawnReadyAt[unit.greatsword], ready)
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
  assert.equal(attack(troop.archer, 110, 60, army).impacts.arrowStone, 2)
  assert.equal(attack(troop.archer, 110, 60, base).impacts.arrowStone, 1)
  assert.equal(attack(troop.archer, 125, 1, army).data[0], 125)
  assert.ok(attack(troop.archer, 125, 1, base).data[0] < 125)
  for (const kind of [troop.archer, troop.infantry]) {
    assert.ok(attack(kind, 180, 1, army).data[0] < attack(kind, 180, 1, base).data[0])
  }
})

test('faction training changes only the relevant weapon lines and army movement', () => {
  const ranks = { ...base, swords: maxRank, volley: maxRank, longbows: maxRank, march: 1 }
  for (const playerRace of Object.keys(plans)) {
    const { unitSpecs } = createHorde({ ...field, playerRace, upgrades: ranks }, 1).snapshot()
    for (const { slot: id } of unitCatalogs[playerRace].order) {
      const trained = unitSpecs.player[id]
      const spec = unitFor(playerRace, id)
      const [power] = spec.powers
      const delay = spec.line === 'infantry' ? 2 * maxRank : spec.line === 'ranged' ? 4 * maxRank : 0
      assert.deepEqual(trained.powers[0], { ...power, ticks: power.ticks - delay })
      assert.equal(trained.structureRange, spec.line === 'ranged' ? power.trigger + 8 * maxRank : undefined)
      assert.equal(trained.body.speed, spec.body.speed * 1.08)
      assert.equal(trained.body.maxHp, spec.body.maxHp)
    }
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
    const { unitSpecs, ...battle } = horde.snapshot()
    assert.equal(unitSpecs.player[troop.archer].structureRange, bow.trigger + 8 * ranks.longbows)
    return battle
  }
  const trained = engage(upgrades)
  assert.ok(trained.guards[0].x > 0)
  assert.ok(trained.hits > 0)
  assert.deepEqual(trained, engage(base))
})

test('shield wall stops one lethal strike, then last blast can win after a wipe', () => {
  const creature = resolveGuard(18, 100, 30)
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
    [['incoming', 4], ['blast', 12]])
  assert.deepEqual(final.effects, [])
  assert.ok(horde.cleared)
})

const bow = archer.attacks[0]
const launchTick = bow.impactTick - bow.flightTicks + 1

test('multishot ignites two distinct targets, respects range and keeps burning between shots', () => {
  const buildings = [
    { x: 0, y: 100, maxHp: 40, material: 'stone' },
    ...[-90, 90, 190].map(x => ({ x, y: 0, maxHp: 40, material: 'wood' })),
  ]
  const horde = createHorde({ ...field, buildings, abilities: new Set(['fireArrows', 'multishot']) }, 1)
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 0 })
  for (let i = 0; i < launchTick; i++) horde.advance()
  const { arrows, burning } = horde.snapshot()
  assert.deepEqual(burning, [0, 0, 0, 0])
  assert.equal(arrows.length, 2)
  assert.ok(arrows.every(shot => shot.flaming))
  for (let i = 0; i < bow.flightTicks; i++) horde.advance()
  assert.deepEqual(horde.snapshot().hp, [40, 40, 40, 40])
  assert.deepEqual(horde.snapshot().damage, [])
  assert.deepEqual(horde.snapshot().burning, [0, 60, 60, 0])
  for (let i = 0; i < 20; i++) horde.advance()
  assert.deepEqual(horde.snapshot().hp, [40, 24, 24, 40])
  assert.deepEqual(horde.snapshot().damage.map(hit => [hit.kind, hit.x, hit.amount]),
    [['fire', -90, 8], ['fire', 90, 8], ['fire', -90, 8], ['fire', 90, 8]])
})

test('multishot prefers a second damageable defender to a stone keep', () => {
  const buildings = [{ x: 0, y: 100, material: 'stone', maxHp: 200 }]
  const guards = [-78, 78].map(x => ({ x, y: 0, creature: guard }))
  const horde = createHorde({ ...field, buildings, guards, abilities: new Set(['multishot']) }, 1)
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 0 })
  for (let t = 0; t < launchTick; t++) horde.advance()
  assert.deepEqual(horde.snapshot().arrows.map(shot => shot.target).sort(), [1, 2])
  for (let t = 0; t < bow.flightTicks; t++) horde.advance()
  const frame = horde.snapshot()
  assert.deepEqual(frame.hp, [200])
  assert.ok(frame.guards.every(defender => defender.hp < guard.body.maxHp))
  assert.equal(frame.deflections.length, 0)
})

test('multishot still deflects when every eligible second target is immune', () => {
  const buildings = [{ x: -90, y: 0, material: 'brick', maxHp: 200 }, { x: 90, y: 0, material: 'stone', maxHp: 200 }]
  const horde = createHorde({ ...field, buildings, abilities: new Set(['multishot', 'fireArrows']) }, 1)
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 0 })
  for (let t = 0; t < launchTick; t++) horde.advance()
  const { arrows } = horde.snapshot()
  assert.deepEqual(arrows.map(shot => shot.target).sort(), [0, 1])
  assert.ok(arrows.every(shot => !shot.flaming))
  for (let t = 0; t < bow.flightTicks; t++) horde.advance()
  const frame = horde.snapshot()
  assert.deepEqual(frame.hp, [200, 200])
  assert.deepEqual(frame.damage, [])
  assert.deepEqual(frame.deflections.map(hit => [hit.x, hit.y]), arrows.map(shot => [shot.toX, shot.toY]))
})

test('a single fire arrow ignites wood and deflects off any masonry', () => {
  for (const [material, duration, damage] of [['wood', 60, 48], ['brick', 0, 0], ['stone', 0, 0], [undefined, 0, 0]]) {
    const buildings = [{ x: 90, y: 0, maxHp: 200, material }]
    const horde = createHorde({ ...field, buildings, abilities: new Set(['fireArrows']) }, 1)
    horde.select(troop.archer)
    horde.spawn({ x: 0, y: 0 })
    for (let t = 0; t < launchTick; t++) horde.advance()
    horde.erase({ x: 0, y: 0 })
    for (let t = 0; t < bow.flightTicks; t++) horde.advance()
    assert.deepEqual(horde.snapshot().burning, [duration])
    assert.deepEqual(horde.snapshot().hp, [200])
    assert.equal(horde.snapshot().deflections.length, duration ? 0 : 1)
    assert.deepEqual(horde.snapshot().damage, [])
    for (let t = 0; t <= duration; t++) horde.advance()
    assert.deepEqual(horde.snapshot().burning, [0])
    assert.deepEqual(horde.snapshot().hp, [200 - damage])
    for (let t = 0; t < 60; t++) horde.advance()
    assert.deepEqual(horde.snapshot().hp, [200 - damage])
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
    if (burning[0] === 60) {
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

test('a Fury volley applies Deadeye through armor and Siegecraft preserves a structural zero', () => {
  const buildings = [{ x: 90, y: 0, material: 'wood', maxHp: 40 }]
  const guards = [{ x: -78, y: 0, creature: guard }]
  const abilities = new Set(['multishot', 'deadeye', 'siegecraft'])
  const horde = createHorde({ ...field, buildings, guards, abilities, spells: new Set(['fury']) }, 1)
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 0 })
  horde.cast('fury')
  for (let i = 0; i <= bow.impactTick; i++) horde.advance()
  const frame = horde.snapshot()
  assert.equal(frame.hp[0], 40)
  assert.equal(frame.guards[0].hp, guard.body.maxHp - 4)
  assert.deepEqual(frame.damage.map(hit => hit.amount), [4])
  assert.equal(frame.deflections.length, 1)
  assert.equal(frame.deflections[0].ricochet, Math.PI)
})

test('a volley only lights arrows bound for wooden buildings and skips targets inside minimum range', () => {
  function volley(x, abilities) {
    const buildings = [{ x, y: 0, material: 'wood', maxHp: 40 }]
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
  const fort = { ...enclose(field.buildings[0], 0, span, 4), materials: { rampart: 'wood', gate: 'wood' } }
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
