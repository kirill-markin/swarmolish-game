import assert from 'node:assert/strict'
import test from 'node:test'
import { bombard } from '../src/content/bombard.ts'
import { buildingCatalogs, reserveTicks, supportRange, bolt, outposts, strongholds } from '../src/content/buildings.ts'
import { faction, guard, resolveGuard, settlementUnit, troop } from '../src/content/creatures.ts'
import { ground } from '../src/content/ground.ts'
import { siteTactics } from '../src/content/battle-rules.ts'
import { unit, unitCatalogs, unitFor } from '../src/content/units.ts'
import { fireArrows, duration } from '../src/content/battle-rules.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import * as defenses from '../src/simulation/defenses.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { createSiteTactics } from '../src/simulation/site-tactics.ts'
import { repairInterval } from '../src/simulation/support.ts'
import { center, tile } from '../src/terrain.ts'
import { isVictory, recruitDoor, stepMs } from '../src/world.ts'

const field = { seed: 1, version: 4, number: 8, width: 640, height: 440, buildings: [], towers: [], guards: [] }
const barracks = { kind: 'barracks', x: 0, y: 0, maxHp: 1 }
const reserve = { x: 90, y: 0, creature: resolveGuard(1, 100, 29), reserveFor: 0 }
const camp = { ...field, towers: [barracks], guards: [reserve] }

function advance(horde, ticks) {
  for (let t = 0; t < ticks; t++) horde.advance()
  return horde.snapshot()
}

test('only the bombard fires and it keeps its tower index among support sites', () => {
  const towers = [
    { ...barracks, x: -160 }, { x: -70, y: 0, maxHp: 40, kind: 'workshop' },
    { x: 70, y: 0, maxHp: 40 }, { x: 160, y: 0, maxHp: 40, kind: 'arsenal' },
  ]
  const horde = createHorde({ ...camp, towers, guards: [{ ...reserve, x: -230 }] }, 1)
  for (const t of towers) horde.spawn({ x: t.x + 25, y: 0 })
  horde.spawn({ x: 0, y: 0 })
  const frame = advance(horde, 1)
  assert.equal(frame.count, 1)
  assert.deepEqual(frame.shells.map(shot => shot.tower), [2])
})

test('demolishing barracks on deployment tick cancels the reserve, but a deployed guard must fall', () => {
  const horde = createHorde(camp, 1)
  advance(horde, reserveTicks - 8)
  horde.spawn({ x: -36, y: 0 })
  const empty = advance(horde, 8)
  assert.equal(empty.tick, reserveTicks)
  assert.equal(empty.guards[0].spawnedAt, 0)
  assert.ok(isVictory(empty) && horde.cleared)

  const replay = createHorde(camp, 2)
  assert.equal(advance(replay, reserveTicks - 1).guards[0].hp, 0)
  const deployed = advance(replay, 1)
  assert.equal(deployed.guards[0].spawnedAt, reserveTicks)
  replay.spawn({ x: -36, y: 0 })
  const ruins = advance(replay, 8)
  assert.deepEqual(ruins.hp, [0])
  assert.equal(ruins.guards[0].hp, 1)
  assert.ok(!isVictory(ruins) && !replay.cleared)
  const end = advance(replay, 100)
  assert.ok(replay.cleared && isVictory(end))
  assert.equal(end.hits, 2)
  assert.equal(deployed.guards[0].hp, 1)
})

test('a crowded door holds the recruit inside', () => {
  const horde = createHorde({ ...camp, towers: [{ ...barracks, maxHp: 100 }] }, 3)
  advance(horde, reserveTicks - 1)
  horde.spawn(recruitDoor('humans', barracks, guard.body.radius))
  assert.equal(advance(horde, 30).guards[0].hp, 0)
})

test('a mill holds one trained worker while its door is blocked and deploys as soon as it clears', () => {
  const mill = { x: 0, y: 0, kind: 'mill', maxHp: 1200 }
  const creature = settlementUnit('demons', unit.worker)
  const home = { x: 30, y: 75, creature, reserveFor: 0 }
  const horde = createHorde({ ...field, race: 'demons', towers: [mill], guards: [home] }, 1)
  const { ticks } = buildingCatalogs.demons.outposts.mill[0].recruit
  assert.deepEqual(horde.snapshot().training, [ticks])
  advance(horde, ticks - 1)
  const door = recruitDoor('demons', mill, creature.body.radius)
  horde.spawn({ x: door.x, y: door.y + 2 })
  const waiting = advance(horde, 1)
  assert.equal(waiting.guards[0].hp, 0)
  assert.deepEqual(waiting.training, [-1])
  horde.erase(door)
  const deployed = advance(horde, 1)
  assert.deepEqual(deployed.training, [0])
  assert.equal(deployed.guards[0].spawnedAt, ticks + 1)
  assert.equal(deployed.guards[0].hp, creature.body.maxHp)
  assert.equal(advance(horde, 2 * ticks).guards[0].spawnedAt, ticks + 1)
})

function attackWorkerSite(race, kind, material) {
  const tower = { kind, x: 0, y: 0, maxHp: 640, material }
  const horde = createHorde({ ...field, race, towers: [tower], abilities: new Set(['fireArrows']) }, 1)
  horde.select(unit.archerElite)
  horde.spawn({ x: -90, y: 0 })
  return horde
}

test('a windmill deflects even fire arrows for one gust, while a village house ignites immediately', () => {
  const house = attackWorkerSite('humans', 'house', 'wood')
  const mill = attackWorkerSite('humans', 'mill', 'wood')
  const houseHit = advance(house, 26)
  const millHit = advance(mill, 26)
  assert.ok(houseHit.burning[0] > 0)
  assert.deepEqual(houseHit.siteEffects, [])
  assert.equal(millHit.hp[0], 640)
  assert.equal(millHit.burning[0], 0)
  assert.equal(millHit.deflections[0].tick, millHit.tick)
  assert.deepEqual(millHit.siteEffects, [{ kind: 'gust', site: 0, until: millHit.tick + siteTactics.gustTicks }])
  const after = advance(mill, siteTactics.gustTicks + 30)
  assert.deepEqual(after.siteEffects, [])
  assert.ok(after.burning[0] > 0)

  const brick = advance(attackWorkerSite('humans', 'mill', 'brick'), 26)
  assert.equal(brick.hp[0], 640)
  assert.equal(brick.burning[0], 0)
  assert.equal(brick.deflections[0].tick, brick.tick)
  assert.deepEqual(brick.siteEffects, [])
})

test('a field cauldron slows ground troops only on the marked entry flank, while an imp nest does not', () => {
  const travel = kind => {
    const horde = attackWorkerSite('demons', kind, 'wood')
    const ready = advance(horde, 26)
    assert.ok(ready.burning[0] > 0)
    horde.select(unit.fast)
    horde.spawn({ x: -51, y: 10 })
    horde.spawn({ x: 51, y: 10 })
    const frame = advance(horde, 1)
    return [ready.siteEffects, frame.data[6] + 51, 51 - frame.data[12]]
  }
  const [unmarked, nestNear, nestFar] = travel('house')
  const [marked, cauldronNear, cauldronFar] = travel('mill')
  assert.deepEqual(unmarked, [])
  assert.deepEqual(marked, [{ kind: 'cinders', site: 0, point: { x: -22, y: 0 }, until: 26 + siteTactics.cinderTicks }])
  assert.ok(Math.abs(cauldronNear - nestNear * siteTactics.cinderPace) < 0.001)
  assert.equal(cauldronFar, nestFar)
})

test('the first burn pulse marks the ignition flank even after a refresh from the opposite side', () => {
  const { interval, damage } = fireArrows
  const cauldron = { kind: 'mill', x: 0, y: 0, maxHp: 640, material: 'wood' }
  for (const side of [-1, 1]) {
    const horde = createHorde({ ...field, race: 'demons', playerRace: 'humans', towers: [cauldron],
      abilities: new Set(['fireArrows']), roster: [unit.archer],
    }, 1)
    horde.spawn({ x: side * 65, y: 0 })
    advance(horde, 5)
    horde.spawn({ x: -side * 65, y: 0 })
    let ignition = horde.snapshot()
    while (!ignition.burning[0] && ignition.tick < 30) ignition = advance(horde, 1)
    assert.ok(ignition.burning[0])
    assert.equal(ignition.hp[0], cauldron.maxHp)
    assert.deepEqual(ignition.siteEffects, [])
    const refreshed = advance(horde, 7)
    assert.ok(refreshed.burning[0] > ignition.burning[0] - 7)
    assert.equal(refreshed.hp[0], cauldron.maxHp)
    const pulse = advance(horde, interval - 7)
    assert.deepEqual(pulse.damage.map(({ kind, amount }) => [kind, amount]), [['fire', damage]])
    assert.deepEqual(pulse.siteEffects, [{
      kind: 'cinders', site: 0, until: ignition.tick + interval + siteTactics.cinderTicks,
      point: { x: side * outposts.mill.radius, y: 0 },
    }])
  }
})

test('a sweep marks the near flank of a field cauldron and leaves its opposite flank open', () => {
  for (const [playerRace, attacker] of [['humans', unit.greatsword], ['demons', unit.legendary]]) {
    const mill = { kind: 'mill', x: 0, y: 0, maxHp: 640, material: 'wood' }
    const horde = createHorde({ ...field, race: 'demons', playerRace, towers: [mill] }, 1)
    horde.select(attacker)
    horde.spawn({ x: -48, y: 0 })
    const hit = advance(horde, 30)
    assert.equal(hit.siteEffects[0].kind, 'cinders')
    assert.deepEqual(hit.siteEffects[0].point, { x: -outposts.mill.radius, y: 0 })
    horde.erase({ x: -48, y: 0 })
    horde.select(unit.fast)
    horde.spawn({ x: -51, y: 0 })
    horde.spawn({ x: 51, y: 0 })
    const traveled = advance(horde, 1)
    const speed = unitFor(playerRace, unit.fast).body.speed
    assert.ok(Math.abs(traveled.data[0] + 51 - speed * siteTactics.cinderPace) < 0.001)
    assert.ok(Math.abs(51 - traveled.data[6] - speed) < 0.001)
  }
})

test('cinders reduce straight archer retreat and the garrison lead against a runner', () => {
  for (const kind of ['house', 'mill']) {
    const towers = [{ kind, x: 0, y: 0, maxHp: 640, material: 'wood', garrison: { range: 72, shots: 1, reloadTicks: 30 } }]
    const horde = createHorde({ ...field, race: 'demons', towers }, 1)
    horde.select(unit.archerElite)
    horde.spawn({ x: -90, y: 0 })
    advance(horde, 26)
    horde.erase({ x: -90, y: 0 })
    horde.select(unit.archer)
    horde.spawn({ x: -36, y: 0 })
    const retreat = advance(horde, 1)
    const pace = kind === 'mill' ? siteTactics.cinderPace : 1
    assert.equal(retreat.data[1], 0)
    assert.ok(Math.abs(-36 - retreat.data[0] - unitFor('humans', unit.archer).powers[0].retreatSpeed * pace) < 0.001)
    horde.erase({ x: -36, y: 0 })
    horde.select(unit.fast)
    horde.spawn({ x: -55, y: 0 })
    const before = advance(horde, 1)
    const [shot] = advance(horde, 1).bolts
    assert.equal(shot.toY, 0)
    assert.ok(Math.abs(shot.toX - before.data[0] - unitFor('humans', unit.fast).body.speed * pace * bolt.flightTicks) < 0.001)
  }
})

test('the garrison leads a Peasant through the last cinder tick and lands its shot', () => {
  const towers = [{ kind: 'mill', x: 0, y: 0, maxHp: 640, material: 'wood', garrison: { range: 72, shots: 1, reloadTicks: 30 } }]
  const horde = createHorde({ ...field, race: 'demons', playerRace: 'humans', towers }, 1)
  horde.select(unit.archerElite)
  horde.spawn({ x: -90, y: 0 })
  const marked = advance(horde, 26)
  const [patch] = marked.siteEffects
  assert.equal(patch.kind, 'cinders')
  horde.erase({ x: -90, y: 0 })
  advance(horde, patch.until - marked.tick - 3)
  horde.select(unit.worker)
  horde.spawn({ x: -57, y: 0 })
  const before = advance(horde, 1)
  const launch = advance(horde, 1)
  const [shot] = launch.bolts
  assert.equal(launch.tick, patch.until - 1)
  assert.ok(Math.hypot(before.data[0] - patch.point.x, before.data[1] - patch.point.y) < bombard.blastRadius)
  const speed = unitFor('humans', unit.worker).body.speed
  assert.equal(shot.toY, 0)
  assert.ok(Math.abs(shot.toX - before.data[0] - speed * (bolt.flightTicks - 1 + siteTactics.cinderPace)) < 0.001)
  const impact = advance(horde, shot.impact - launch.tick)
  assert.equal(impact.casualties, 1)
  assert.equal(impact.count, 0)
})

test('the garrison leads a road runner through staggered cinder, Ashbow and Haste expiries', () => {
  const ashbow = settlementUnit('demons', unit.archer)
  const creature = {
    ...ashbow, powers: [{ ...ashbow.powers[0], trigger: 220 }],
    behavior: { ...ashbow.behavior, aggro: 0, leash: 0 },
  }
  const width = 648, height = 432
  const terrain = { cells: Array(width * height / tile ** 2).fill(ground.grass),
    trail: Array.from({ length: 31 }, (_, i) => ({ x: (i - 15) * tile, y: 0 })) }
  const towers = [{ kind: 'mill', x: 0, y: 0, maxHp: 640, material: 'wood', garrison: { range: 50, shots: 1, reloadTicks: 30 } }]
  const horde = createHorde({ ...field, race: 'demons', playerRace: 'humans', width, height, terrain, towers,
    guards: [{ x: 0, y: -90, creature }], spells: new Set(['haste']) }, 1)
  horde.select(unit.archerElite)
  horde.spawn({ x: -90, y: 0 })
  const marked = advance(horde, 27)
  const [patch] = marked.siteEffects
  assert.equal(patch.kind, 'cinders')
  horde.erase({ x: -90, y: 0 })

  const launch = patch.until - 5
  const hasteEnd = launch + 8
  const castAt = hasteEnd - Math.round(duration * 1000 / stepMs) - 1
  advance(horde, castAt - marked.tick)
  horde.cast('haste')
  const spawnAt = launch - 30
  advance(horde, spawnAt - castAt)
  horde.select(unit.worker)
  horde.spawn({ x: -141, y: 0 })
  const before = advance(horde, launch - 1 - spawnAt)
  assert.ok(Math.hypot(before.data[0] - patch.point.x, before.data[1] - patch.point.y) < bombard.blastRadius)
  const slowEnd = before.effects.find(effect => effect.kind === 'disrupt').tick + 18
  assert.equal(slowEnd, launch + 7)

  const [shot] = advance(horde, 1).bolts
  assert.equal(shot.impact, launch + bolt.flightTicks)
  assert.equal(shot.elevation, undefined)
  const pace = unitFor('humans', unit.worker).body.speed * 1.4
  let expected = before.data[0]
  for (let tick = launch; tick < shot.impact; tick++) {
    expected += pace * (tick < hasteEnd ? 1.5 : 1) * (tick < slowEnd ? .55 : 1) * (tick < patch.until ? siteTactics.cinderPace : 1)
  }
  assert.ok(Math.abs(shot.toX - expected) < .001)
  assert.equal(advance(horde, bolt.flightTicks).casualties, 1)
})

test('overlapping cinder patches last until the latest live expiry', () => {
  const towers = [{ kind: 'mill', x: 0, y: 0, maxHp: 640 }, { kind: 'mill', x: -65, y: 0, maxHp: 640 }]
  const hp = towers.map(tower => tower.maxHp)
  const tactics = createSiteTactics(resolveBattleInput({ ...field, race: 'demons', towers }, unitCatalogs.humans, []), towers, hp)
  tactics.damaged(0, 1, -22, 0, undefined)
  tactics.damaged(1, 5, -43, 0, undefined)
  const start = siteTactics.cinderTicks
  assert.equal(tactics.cinderTicks(start, -32, 0), 5)
  assert.equal(tactics.cinderTicks(start + 1, -32, 0), 4)
  assert.equal(tactics.cinderTicks(start + 5, -32, 0), 0)
  assert.equal(tactics.cinderTicks(start, 32, 0), 0)
  hp[1] = 0
  assert.equal(tactics.cinderTicks(start, -32, 0), 1)
})

test('a Hookwing flies over cinders at full speed and takes the ordinary garrison lead', () => {
  const towers = [{ kind: 'mill', x: 0, y: 0, maxHp: 640, material: 'wood', garrison: { range: 58, shots: 1, reloadTicks: 30 } }]
  const level = { ...field, race: 'demons', playerRace: 'demons', width: 648, height: 432, towers }
  const cells = Array.from({ length: level.width * level.height / tile ** 2 }, (_, i) => {
    const { x, y } = center(level, i)
    return (x === -54 || x === -42) && Math.abs(y) < 60 ? ground.water : ground.grass
  })
  const horde = createHorde({ ...level, terrain: { cells, trail: [] } }, 1)
  horde.select(unit.archerElite)
  horde.spawn({ x: -90, y: 0 })
  advance(horde, 27)
  horde.erase({ x: -90, y: 0 })
  horde.select(unit.flier)
  horde.spawn({ x: -71, y: 0 })
  const before = advance(horde, 5)
  const [mark] = before.siteEffects
  assert.equal(mark.kind, 'cinders')
  assert.ok(Math.hypot(before.data[0] - mark.point.x, before.data[1] - mark.point.y) < bombard.blastRadius)
  assert.deepEqual(before.airborne, [0])
  const after = advance(horde, 1)
  const speed = unitFor('demons', unit.flier).body.speed
  assert.ok(Math.abs(after.data[0] - before.data[0] - speed) < 0.001)
  assert.ok(Math.abs(after.bolts[0].toX - before.data[0] - speed * bolt.flightTicks) < 0.001)
})

test('a Magma cannon catches a runner slowed by cinders', () => {
  const worker = settlementUnit('demons', unit.worker)
  const creature = { ...worker, behavior: { ...worker.behavior, aggro: 0 } }
  for (const kind of ['house', 'mill']) {
    const towers = [{ kind, x: 0, y: 0, maxHp: 640, material: 'wood' }, { x: 120, y: 0, maxHp: 1440 }]
    const guards = [{ x: -6, y: -66, creature }]
    const horde = createHorde({ ...field, race: 'demons', playerRace: 'demons', towers, guards }, 1)
    horde.select(unit.archerElite)
    horde.spawn({ x: -90, y: 0 })
    assert.ok(advance(horde, 27).hp[0] < towers[0].maxHp)
    horde.erase({ x: -90, y: 0 })
    horde.select(unit.fast)
    horde.spawn({ x: -54, y: -16 })
    const firing = advance(horde, 4)
    const [shot] = firing.shells
    assert.equal(shot.tower, 1)
    const impact = advance(horde, shot.impact - firing.tick)
    assert.equal(impact.damage.find(hit => hit.kind === 'incoming' && hit.tick === impact.tick)?.amount,
      kind === 'mill' ? bombard.damage : undefined)
  }
})

test('Manor and Horn hall show a warning before a single extra volley', () => {
  for (const race of ['humans', 'demons']) {
    for (const kind of ['manor', 'abbey']) {
      const { garrison } = strongholds[kind]
      const site = { kind, x: 0, y: 0, maxHp: 640, material: 'wood', garrison }
      const level = { ...field, race, buildings: [site], abilities: new Set(['shieldWall']) }
      const horde = createHorde(level, 1)
      for (let i = 0; i < 8; i++) {
        const angle = 2 * Math.PI * i / 8
        horde.spawn({ x: 48 * Math.cos(angle), y: 48 * Math.sin(angle) })
      }
      const wounded = advance(horde, 4)
      const until = wounded.tick + siteTactics.volleyTicks
      assert.deepEqual(wounded.siteEffects, kind === 'manor' ? [{ kind: 'volley', site: 0, until }] : [])
      const fires = advance(horde, siteTactics.volleyTicks)
      assert.equal(fires.bolts.length, kind === 'manor' ? 2 * garrison.shots : 0)
      assert.deepEqual(fires.siteEffects, [])
      assert.deepEqual(advance(horde, garrison.reloadTicks).siteEffects, [])
    }
  }
})

test('Abbey and Ash shrine each intercept one lethal blow to a linked defender', () => {
  const base = resolveGuard(1, 100, 29)
  const creature = { ...base, behavior: { ...base.behavior, aggro: 0 } }
  const guards = [{ x: 0, y: 0, creature }]
  for (const race of ['humans', 'demons']) {
    for (const shrineFalls of [false, true]) {
      const site = { kind: 'abbey', x: 110, y: 0, maxHp: 4, material: 'wood' }
      const horde = createHorde({ ...field, race, buildings: [site], guards }, 1)
      assert.deepEqual(horde.snapshot().siteEffects, [{ kind: 'ward', site: 0, guard: 0, until: Infinity }])
      if (shrineFalls) {
        horde.spawn({ x: 158, y: 0 })
        assert.equal(advance(horde, 8).hp[0], 0)
      }
      horde.select(unit.archerElite)
      horde.spawn({ x: -70, y: 0 })
      const first = advance(horde, 26)
      assert.equal(first.guards[0].hp, shrineFalls ? 0 : 1)
      assert.equal(first.deflections.length, shrineFalls ? 0 : 1)
      assert.deepEqual(first.siteEffects, [])
      assert.equal(advance(horde, 60).guards[0].hp, 0)
    }
  }
})

test('a resolved outpost ward absorbs one lethal hit to a starting guard', () => {
  const creature = resolveGuard(1, 100, 29)
  const live = { kind: 'arsenal', x: 110, y: 0, maxHp: 120 }
  const guards = [{ x: 0, y: 0, creature: { ...creature, behavior: { ...creature.behavior, aggro: 0 } } }]
  for (const towers of [[live], [{ ...live, x: 0, y: 100, maxHp: 0 }, live]]) {
    const level = resolveBattleInput({ ...field, towers, guards, roster: [unit.archerElite] }, unitCatalogs.humans, [unit.archerElite])
    const horde = createBattleHorde({ ...level, sites: level.sites.map(site => ({ ...site, tactic: 'ward' })) }, 1, defenses)
    assert.deepEqual(horde.snapshot().siteEffects, [{ kind: 'ward', site: towers.length - 1, guard: 0, until: Infinity }])
    horde.spawn({ x: -70, y: 0 })
    const blocked = advance(horde, 26)
    assert.equal(blocked.guards[0].hp, creature.body.maxHp)
    assert.equal(blocked.deflections.length, 1)
    assert.deepEqual(blocked.siteEffects, [])
    assert.equal(advance(horde, 60).guards[0].hp, 0)
  }
})

test('a recruit marches from the barracks to its post, and a fallen one is trained again in the same slot', () => {
  const horde = createHorde({ ...camp, towers: [{ ...barracks, maxHp: 100 }] }, 3)
  const [first] = advance(horde, reserveTicks).guards
  const door = recruitDoor('humans', barracks, guard.body.radius)
  assert.deepEqual([first.x, first.y, first.spawnedAt], [door.x, door.y, reserveTicks])
  const [posted] = advance(horde, 150).guards
  assert.deepEqual([posted.x, posted.y], [reserve.x, reserve.y])
  horde.spawn({ x: reserve.x + 19, y: reserve.y })
  let killed = horde.snapshot()
  for (let t = 0; t < 20 && killed.guards[0].hp; t++) killed = advance(horde, 1)
  assert.equal(killed.guards[0].hp, 0)
  assert.equal(advance(horde, reserveTicks - 1).guards[0].hp, 0)
  const next = advance(horde, 1)
  assert.deepEqual(next.guards, [{ ...first, spawnedAt: next.tick }])
})

test('simultaneous deployments respect guard footprints', () => {
  const towers = [barracks, { ...barracks, x: 20 }]
  const guards = [reserve, { ...reserve, x: 110, reserveFor: 1 }]
  const horde = createHorde({ ...field, towers, guards }, 4)
  assert.deepEqual(advance(horde, reserveTicks).guards.map(g => g.hp), [1, 0])
})

test('each barracks needs exactly one reserve slot', () => {
  assert.throws(() => createHorde({ ...camp, guards: [reserve, reserve] }, 5), RangeError)
  assert.throws(() => createHorde({ ...camp, guards: [] }, 5), RangeError)
  assert.throws(() => createHorde({ ...camp, towers: [] }, 5), RangeError)
})

test('workshops repair other live structures within range and stop when destroyed', () => {
  const buildings = [{ x: -supportRange - 1, y: 0, material: 'wood', maxHp: 40 }, { x: 0, y: 130, material: 'wood', maxHp: 12 }]
  const towers = [
    { x: 0, y: 0, maxHp: 20, kind: 'workshop' },
    { x: supportRange, y: 0, material: 'wood', maxHp: 40, kind: 'arsenal' },
  ]
  const horde = createHorde({ ...field, buildings, towers }, 6)
  for (const x of [36, supportRange + 36, buildings[0].x - 49]) horde.spawn({ x, y: 0 })
  horde.spawn({ x: 0, y: buildings[1].y + 49 })
  const before = advance(horde, repairInterval - 1)
  assert.deepEqual(before.hp, [28, 0, 8, 28])
  const pulse = advance(horde, 1)
  assert.deepEqual(pulse.hp, [28, 0, 8, 32])
  assert.deepEqual(pulse.repairs, [{ workshop: 0, target: 3, tick: repairInterval }])
  const ruins = advance(horde, repairInterval)
  assert.equal(ruins.hp[2], 0)
  assert.deepEqual(ruins.repairs, [])
})

test('workshops extend a sustained siege until the keep exhausts its repair allowance', () => {
  const towers = [-1, 1].map(side => ({ kind: 'workshop', x: side * supportRange, y: 0, maxHp: 480 }))
  function siege(maxHp, workshops, firstRepair) {
    const buildings = [{ x: 0, y: 0, material: 'wood', maxHp }]
    const horde = createHorde({ ...field, buildings, towers: workshops }, 9)
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6
      horde.spawn({ x: 49 * Math.cos(angle), y: 49 * Math.sin(angle) })
    }
    let frame = advance(horde, repairInterval)
    assert.equal(frame.hp[0], maxHp - 4 * frame.hits + firstRepair)
    assert.equal(frame.repairs.length, workshops.length ? 1 : 0)
    while (frame.hp[0] && frame.tick < 3000) frame = advance(horde, 1)
    assert.equal(frame.hp[0], 0)
    assert.deepEqual(frame.repairs, [])
    return frame
  }
  const exposed = siege(2400, [], 0)
  const defended = siege(2400, towers, 72)
  assert.ok(defended.tick >= exposed.tick * 1.2)
  assert.equal(defended.hits, 750)
  assert.equal(siege(4000, towers, 80).hits, 1250)
})

test('only restored HP counts toward the allowance and a lone arbalist can finish the siege', () => {
  const buildings = [{ x: 0, y: 0, material: 'wood', maxHp: 160 }]
  const towers = [{ kind: 'workshop', x: supportRange, y: 0, maxHp: 8 }]
  const horde = createHorde({ ...field, buildings, towers }, 10)
  horde.select(unit.archerElite)
  horde.spawn({ x: 0, y: 80 })
  const first = advance(horde, repairInterval)
  assert.equal(first.hp[0], 160)
  assert.deepEqual(first.repairBudget, [38, 4])
  const exhausted = advance(horde, 24 * repairInterval)
  assert.equal(exhausted.hp[0], 200 - 2 * exhausted.hits)
  assert.deepEqual(exhausted.repairs, [])
  const end = advance(horde, 5500)
  assert.ok(isVictory(end))
  assert.equal(end.hits, 104)
})

test('overlapping workshops cannot stall one arbalist or revive a keep', () => {
  const buildings = [{ x: 0, y: 0, material: 'wood', maxHp: 12 }]
  const towers = [-1, 1].map(side => ({ kind: 'workshop', x: side * supportRange, y: 0, maxHp: 8 }))
  const horde = createHorde({ ...field, buildings, towers }, 7)
  horde.select(unit.archerElite)
  horde.spawn({ x: 0, y: 80 })
  const pulse = advance(horde, repairInterval)
  assert.equal(pulse.hp[0], 12)
  assert.equal(pulse.repairs.length, 1)
  let ruins = pulse
  while (ruins.hp[0] && ruins.tick < 500) ruins = advance(horde, 1)
  assert.deepEqual(ruins.hp, [0, 8, 8])
  assert.deepEqual(ruins.repairs, [])
  assert.ok(isVictory(advance(horde, 600)))
})

test('Arsenal and Wrath vault telegraph one recovery charge with a live source in range', () => {
  const [attack] = guard.attacks
  for (const race of ['humans', 'demons']) {
    for (const [x, demolish, bonus] of [[supportRange, false, 10], [supportRange + 1, false, 0], [supportRange, true, 0]]) {
      const towers = [{ kind: 'arsenal', x, y: 0, material: 'wood', maxHp: 1 }]
      const guards = [{ x: 0, y: 0, creature: guard }]
      const horde = createHorde({ ...field, race, towers, guards, abilities: new Set(['shieldWall']) }, 8)
      horde.spawn({ x: -19, y: 0 })
      const windup = advance(horde, 1)
      assert.deepEqual(windup.siteEffects, x === supportRange
        ? [{ kind: 'charge', site: 0, guard: 0, until: 1 + siteTactics.chargeTicks }] : [])
      assert.equal(advance(horde, attack.impactTick).guards[0].attackTick, attack.impactTick)
      if (demolish) horde.spawn({ x: x + 36, y: 0 })
      const next = advance(horde, attack.ticks - attack.impactTick - bonus)
      assert.equal(next.guards[0].attackTick, 0)
      assert.equal(next.hp[0], demolish ? 0 : 1)
      assert.equal(advance(horde, attack.impactTick - 1).casualties, 0)
      assert.equal(advance(horde, 1).casualties, 1)
      const spent = x === supportRange && !demolish
        ? [{ kind: 'spentCharge', site: 0, until: 1 + siteTactics.chargeTicks }] : []
      assert.deepEqual(advance(horde, siteTactics.chargeTicks).siteEffects, spent)
      horde.spawn({ x: -19, y: 0 })
      assert.deepEqual(advance(horde, 3).siteEffects, spent)
    }
  }
})

test('an Arsenal stays spent when a charged guard’s reserve returns before the charge expires', () => {
  const infantry = settlementUnit('humans', unit.infantry)
  const creature = { ...infantry, body: { ...infantry.body, maxHp: 1, speed: 0 } }
  const towers = [{ ...barracks, maxHp: 120 }, { kind: 'arsenal', x: 110, y: 0, maxHp: 120 }]
  const door = recruitDoor('humans', towers[0], creature.body.radius)
  const guards = [{ ...door, creature, reserveFor: 0 }]
  const level = resolveBattleInput({ ...field, towers, guards, roster: [unit.infantry] }, unitCatalogs.humans, [unit.infantry])
  const horde = createBattleHorde({
    ...level, towerRules: [{ ...level.towerRules[0], recruitTicks: 3 }, level.towerRules[1]],
  }, 1, defenses)
  assert.equal(advance(horde, 3).guards[0].spawnedAt, 3)
  horde.spawn({ x: door.x, y: door.y + 11 })
  const until = 4 + siteTactics.chargeTicks
  assert.deepEqual(advance(horde, 1).siteEffects, [{ kind: 'charge', site: 1, guard: 0, until }])
  let frame = horde.snapshot()
  while (frame.guards[0].hp && frame.tick < 20) frame = advance(horde, 1)
  assert.equal(frame.guards[0].hp, 0)
  horde.erase({ x: frame.data[0], y: frame.data[1] })
  assert.equal(advance(horde, 3).guards[0].spawnedAt, frame.tick + 3)
  horde.spawn({ x: door.x, y: door.y + 11 })
  const fresh = advance(horde, 1)
  assert.equal(fresh.guards[0].attackTick, 0)
  assert.ok(fresh.tick < until)
  assert.deepEqual(fresh.siteEffects, [{ kind: 'spentCharge', site: 1, until }])
})

test('a barracks boosts nearby defenders at impact while it is standing', () => {
  const creature = settlementUnit('humans', unit.infantry)
  const { impactTick, damage } = creature.powers[0]
  for (const falls of [false, true]) {
    const tower = { ...barracks, x: supportRange }
    const guards = [{ x: 0, y: 0, creature }, { ...reserve, x: supportRange, y: 80 }]
    const horde = createHorde({ ...field, race: 'humans', towers: [tower], guards }, 1)
    if (falls) horde.spawn({ x: tower.x + 36, y: 0 })
    horde.advance()
    horde.spawn({ x: -10, y: 0 })
    const frame = advance(horde, impactTick + 1)
    assert.equal(frame.hp[0], falls ? 0 : tower.maxHp)
    assert.equal(frame.damage.find(hit => hit.kind === 'incoming').amount, falls ? damage : Math.round(damage * 1.25))
  }
})

test('a deployed hospital medic can reach and heal an ally after the hospital falls', () => {
  const hospital = { x: 0, y: 0, kind: 'hospital', maxHp: 4 }
  const medic = settlementUnit('humans', unit.medic)
  const ally = settlementUnit('humans', unit.greatsword)
  const guards = [{ x: 104, y: 60, creature: ally }, { x: 0, y: 60, creature: medic, reserveFor: 0 }]
  const horde = createHorde({ ...field, race: 'humans', towers: [hospital], guards }, 1)
  const deployed = advance(horde, buildingCatalogs.humans.outposts.hospital[0].recruit.ticks)
  assert.equal(deployed.guards[1].hp, medic.body.maxHp)
  horde.spawn({ x: -36, y: 0 })
  horde.select(troop.archer)
  horde.spawn({ x: 170, y: 60 })
  const ruins = advance(horde, 8)
  assert.equal(ruins.hp[0], 0)
  assert.ok(ruins.guards[1].x > deployed.guards[1].x)
  let state = ruins
  for (let i = 0; i < 150 && !state.unitHeals.length; i++) state = advance(horde, 1)
  assert.ok(state.unitHeals.some(heal => heal.faction === faction.enemy && heal.amount > 0))
  assert.equal(state.training[1], 0)
  assert.equal(state.heals.length, 0)
  assert.ok(!isVictory(state))
})

test('a hospital heals wounded guards within range until it falls', () => {
  const creature = resolveGuard(400, 100, 29)
  const heal = x => {
    const towers = [{ kind: 'hospital', x, y: 0, maxHp: 1 }]
    const horde = createHorde({ ...field, towers, guards: [{ x: 0, y: 0, creature }] }, 11)
    horde.select(troop.archer)
    for (const y of [-80, 80]) horde.spawn({ x: 0, y })
    const before = advance(horde, repairInterval - 1)
    const after = advance(horde, 1)
    assert.ok(before.guards[0].hp < 400)
    return [before.guards[0].hp, after.guards[0].hp, after.heals.length, after.hits - before.hits]
  }
  const [hurt, healed, pulses, hits] = heal(150)
  assert.equal(pulses, 1)
  assert.equal(healed, Math.min(400, hurt - hits + buildingCatalogs.humans.outposts.hospital[0].support.amount))
  const [wounded, untreated, none, more] = heal(300)
  assert.equal(none, 0)
  assert.equal(untreated, wounded - more)
})

test('a lone archer can exhaust hospital healing and finish the siege', () => {
  const base = resolveGuard(28, 100, 29)
  const creature = { ...base, behavior: { ...base.behavior, aggro: 0 } }
  const level = { ...field, towers: [{ kind: 'hospital', x: 120, y: 0, maxHp: 4 }], guards: [{ x: 0, y: 0, creature }] }
  const horde = createHorde({ ...level, abilities: new Set(['fireArrows']) }, 1)
  horde.select(troop.archer)
  horde.spawn({ x: -75, y: 0 })
  const end = advance(horde, 2700)
  assert.ok(isVictory(end))
  assert.equal(end.hits, 2 * creature.body.maxHp + 1)
})
