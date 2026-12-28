import assert from 'node:assert/strict'
import test from 'node:test'
import { biomeId } from '../src/content/biomes.ts'
import { outposts, strongholds } from '../src/content/buildings.ts'
import { role } from '../src/content/combat-roles.ts'
import { faction, settlementUnit } from '../src/content/creatures.ts'
import { ground } from '../src/content/ground.ts'
import { actionFrame, defineUnitCatalogs, unit, unitCatalogs, unitFor } from '../src/content/units.ts'
import { enclose, overlaps } from '../src/fort.ts'
import { baseRanks, maxRank, trainUnit } from '../src/progression.ts'
import { ring, ringFrame, ringRow } from '../src/rendering/effects.ts'
import { unitAttackFrame } from '../src/rendering/unit-sheet.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { blockedLanding, landingSearch, navigation } from '../src/simulation/navigation.ts'
import { center, tile } from '../src/terrain.ts'
import { eraserRadius, powerImpactTicks, stride } from '../src/world.ts'

const body = { radius: 4.5, maxHp: 100, speed: 0 }
const strike = { shape: 'single', trigger: 10, damage: 7, wallDamage: 2, ticks: 12, impactTick: 5 }
const mend = { shape: 'heal', trigger: 18, amount: 6, ticks: 20, impactTick: 3 }
const bow = {
  shape: 'arrow', trigger: 70, minRange: 25, resumeRange: 35, retreatSpeed: .6,
  damage: 11, ticks: 18, impactTick: 7, flightTicks: 3,
}
const passive = { ...strike, trigger: 0 }
const wound = { ...strike, trigger: 27, damage: 24, ticks: 50, impactTick: 3 }
const mixed = unit.engineer
const inert = unit.worker
const harasser = unit.fast
const airBlocker = unit.flier
const flat = {
  seed: 1, version: 1, number: 12, width: 648, height: 480, race: 'humans', playerRace: 'humans',
  biome: biomeId.grassland, buildings: [{ x: 290, y: 170, kind: 'hut', maxHp: 120 }], towers: [],
  roster: [mixed, inert, harasser],
}

function guard(id, x, y, powers) {
  return { x, y, creature: { ...settlementUnit('humans', id), combatRole: undefined, body, powers } }
}

function battle(guards, powers, changes, mixedOverrides) {
  const { humans, demons } = unitCatalogs
  const fixtures = new Map([[mixed, powers], [inert, [passive]], [harasser, [wound]]])
  const entries = humans.order.map(entry => entry.slot === airBlocker ? {
    ...entry, body, movement: { kind: 'flight', airStrike: true, altitude: 34 },
    powers: [{ ...strike, trigger: 300, damage: 0, ticks: 600, impactTick: 500 }],
  } : fixtures.has(entry.slot)
    ? { ...entry, combatRole: undefined, body, powers: fixtures.get(entry.slot), ...(entry.slot === mixed && mixedOverrides) } : entry)
  const { humans: catalog } = defineUnitCatalogs({
    humans: { ...humans, entries, retired: [] },
    demons: { ...demons, entries: demons.order, retired: [] },
  })
  return createHorde({ ...flat, guards, ...changes }, 1, catalog)
}

function spawn(horde, id, x, y) {
  horde.select(id)
  horde.spawn({ x, y })
}

function at(horde, tick) {
  let frame = horde.snapshot()
  while (frame.tick < tick) {
    horde.advance()
    const next = horde.snapshot()
    assert.equal(next.tick, frame.tick + 1)
    frame = next
  }
  return frame
}

function action(frame, owner) {
  if (owner === faction.enemy) {
    const index = frame.unitSpecs.settlement.findIndex(spec => spec.id === mixed)
    const guard = frame.guards[index]
    return { index: guard.powerIndex ?? 0, age: guard.attackTick, spec: frame.unitSpecs.settlement[index] }
  }
  for (let i = 0; i < frame.data.length; i += stride) {
    if (frame.data[i + 5] === mixed) {
      return { index: frame.playerPowerIndices?.[i] ?? 0, age: frame.data[i + 4], spec: frame.unitSpecs.player[mixed] }
    }
  }
  assert.fail('Missing mixed player unit')
}

function addAirCrowd(horde, crowd) {
  const count = horde.snapshot().count
  for (const { x, y } of crowd) spawn(horde, airBlocker, x, y)
  horde.advance()
  const frame = horde.snapshot()
  assert.equal(frame.count, count + crowd.length)
  assert.ok(crowd.every((_, i) => frame.airborne.includes((count + i) * stride)))
}

function expectAction(frame, owner, index, age) {
  const active = action(frame, owner)
  assert.equal(active.index, index, `power at tick ${frame.tick}`)
  assert.equal(active.age, age, `action age at tick ${frame.tick}`)
  const power = active.spec.powers[active.index]
  if (age === actionFrame(power)) assert.equal(unitAttackFrame(power, age), 6)
}

for (const [label, owner] of Object.entries(faction)) {
  const player = owner === faction.player
  test(`${label}: a combat medic finishes its attack, heals the wounded flank, then attacks during heal recovery`, () => {
    const powers = [mend, strike]
    const horde = battle(player
      ? [guard(inert, 18, 0, [passive]), guard(harasser, 0, -55, [wound])]
      : [guard(mixed, 0, 0, powers), guard(inert, 0, -23, [passive])], powers)
    spawn(horde, inert, -110, 0)
    if (player) {
      spawn(horde, inert, 0, -23)
      spawn(horde, mixed, 0, 0)
    } else {
      spawn(horde, inert, 18, 0)
      spawn(horde, harasser, 0, -55)
    }

    expectAction(at(horde, 1), owner, 1, 0)
    expectAction(at(horde, 4), owner, 1, 3)
    const attack = at(horde, 6)
    expectAction(attack, owner, 1, 5)
    assert.ok(attack.damage.some(hit => hit.tick === 6 && hit.amount === strike.damage && hit.kind === (player ? 'melee' : 'incoming')))
    expectAction(at(horde, 7), owner, 0, 0)
    if (player) horde.erase({ x: -110, y: 0 })
    const healed = at(horde, 10)
    expectAction(healed, owner, 0, 3)
    assert.deepEqual(healed.unitHeals, [{ x: 0, y: -23, amount: 6, tick: 10, faction: owner }])
    assert.equal(healed.count, 2 + Number(!player))
    expectAction(at(horde, 13), owner, 1, 0)
    expectAction(at(horde, 18), owner, 1, 5)
    expectAction(at(horde, 30), owner, 1, 5)
    expectAction(at(horde, 31), owner, 0, 0)
    assert.deepEqual(at(horde, 34).unitHeals, [{ x: 0, y: -23, amount: 6, tick: 34, faction: owner }])
    expectAction(structuredClone(attack), owner, 1, 5)
  })

  test(`${label}: a ready heal takes priority over an attack when both targets are in reach`, () => {
    const powers = [mend, strike]
    const horde = battle(player
      ? [guard(inert, 18, 0, [passive]), guard(harasser, 0, -55, [wound])]
      : [guard(mixed, 0, 0, powers), guard(inert, 0, -23, [passive])], powers)
    spawn(horde, player ? inert : harasser, 0, player ? -23 : -55)
    assert.ok(at(horde, 4).damage.some(hit => hit.tick === 4 && hit.amount === wound.damage))
    spawn(horde, player ? mixed : inert, player ? 0 : 18, 0)
    expectAction(at(horde, 5), owner, 0, 0)
    assert.deepEqual(at(horde, 8).unitHeals, [{ x: 0, y: -23, amount: 6, tick: 8, faction: owner }])
    expectAction(at(horde, 9), owner, 1, 0)
  })

  test(`${label}: a ready bow chooses a farther valid enemy over a closer enemy inside minimum range`, () => {
    const powers = [bow, strike]
    const horde = battle(player
      ? [guard(inert, 18, 0, [passive]), guard(inert, 0, 60, [passive])]
      : [guard(mixed, 0, 0, powers)], powers)
    if (player) spawn(horde, mixed, 0, 0)
    else {
      spawn(horde, inert, 18, 0)
      spawn(horde, inert, 0, 60)
    }

    expectAction(at(horde, 1), owner, 0, 0)
    const shot = at(horde, 5)
    expectAction(shot, owner, 0, 4)
    assert.deepEqual(shot.arrows.map(({ toX, toY, impact, faction }) => [toX, toY, impact, faction]), [[0, 55.5, 8, owner]])
    expectAction(at(horde, 6), owner, 1, 0)
    assert.ok(at(horde, 8).damage.some(hit => hit.tick === 8 && hit.amount === bow.damage && hit.kind === (player ? 'arrow' : 'incoming')))
    assert.ok(at(horde, 11).damage.some(hit => hit.tick === 11 && hit.amount === strike.damage && hit.kind === (player ? 'melee' : 'incoming')))
  })
}

test('Infantry intercepts an attacking defender over a closer defender using a heal', () => {
  const powers = [mend, strike]
  const horde = battle([
    guard(mixed, 18, 0, powers), guard(inert, 18, 24, [passive]),
    guard(harasser, -28, 0, [{ ...wound, ticks: 70, impactTick: 30 }]),
  ], powers, { roster: [...flat.roster, unit.infantry] })
  spawn(horde, inert, -52, 0)
  spawn(horde, harasser, 18, 49)
  const before = at(horde, 5)
  expectAction(before, faction.enemy, 0, 0)
  assert.equal(before.guards[2].attackTick, 4)
  spawn(horde, unit.infantry, 0, 0)
  assert.ok(at(horde, 6).data[2 * stride] < 0)
})

test('defending Infantry and Flint Jackals cue their chosen target within the shared cap', () => {
  const guards = []
  const lanes = [-120, -40, 40, 120]
  const defenders = lanes.map((y, i) => {
    const jackal = i % 2 === 0
    if (jackal) guards.push(guard(harasser, 54, y, [{ ...wound, damage: 55, trigger: 30, impactTick: 0 }]))
    const index = guards.length
    const post = guard(jackal ? unit.fast : unit.infantry, 0, y, jackal ? [mend, strike] : [strike])
    post.creature.body = { ...body, speed: 4 }
    post.creature.combatRole = jackal ? role.jackal : role.infantry
    guards.push(post)
    return index
  })
  const horde = battle(guards, [{ ...strike, trigger: 28, impactTick: 20, ticks: 50 }])
  for (const y of lanes) spawn(horde, mixed, 24, y)
  const starting = at(horde, 3)
  assert.ok(defenders.every(i => starting.guards[i].attackTick === 0))
  assert.deepEqual(starting.effects.filter(effect => effect.kind === 'rush').map(({ y, tick }) => [y, tick]),
    lanes.slice(0, 3).map(y => [y, starting.tick]))
})

test('erasing a committed defender’s bow target cancels the windup before choosing a new one', () => {
  const powers = [bow, strike]
  const horde = battle([guard(mixed, 0, 0, powers)], powers)
  spawn(horde, inert, 0, 60)
  spawn(horde, inert, 18, 0)
  expectAction(at(horde, 2), faction.enemy, 0, 1)
  horde.erase({ x: 0, y: 60 })
  expectAction(at(horde, 3), faction.enemy, 1, 0)
  spawn(horde, inert, 0, 60)
  assert.equal(at(horde, 7).arrows.length, 0)
  expectAction(at(horde, 8), faction.enemy, 1, 5)
  expectAction(at(horde, 9), faction.enemy, 0, 0)
  assert.equal(at(horde, 13).arrows.length, 1)
})

test('a reserve gets fresh power timers and a shot at its previous life misses', () => {
  const defenderPowers = [strike, { ...bow, ticks: 500 }]
  const reserve = guard(mixed, 0, 0, defenderPowers)
  reserve.creature.body = { ...body, maxHp: 20 }
  reserve.reserveFor = 0
  const flightTicks = 180
  const longBow = { ...bow, trigger: 55, ticks: 500, impactTick: 4 + flightTicks, flightTicks }
  const barracks = {
    x: 0, y: -outposts.barracks.radius - body.radius - 1, kind: 'barracks', maxHp: 1520,
    garrison: { shots: 0, reloadTicks: 30, range: 0 },
  }
  const horde = battle([reserve], [longBow, strike], { towers: [barracks] })
  const deploy = outposts.barracks.recruit.ticks
  assert.equal(at(horde, deploy).guards[0].spawnedAt, deploy)
  spawn(horde, mixed, 0, 60)
  expectAction(at(horde, deploy + 1), faction.enemy, 1, 0)
  const launched = at(horde, deploy + 5)
  const incoming = launched.arrows.find(shot => shot.faction === faction.enemy)
  const outgoing = launched.arrows.find(shot => shot.faction === faction.player)
  assert.ok(incoming && outgoing)
  assert.equal(outgoing.impact, deploy + 5 + flightTicks)
  assert.ok(at(horde, incoming.impact).damage.some(hit => hit.kind === 'incoming' && hit.amount === 14))

  spawn(horde, harasser, 18, 0)
  const death = at(horde, incoming.impact + 4)
  assert.equal(death.guards[0].hp, 0)
  assert.equal(death.guards[0].attackTick, -1)
  assert.equal(death.guards[0].powerIndex, undefined)
  horde.erase({ x: 18, y: 0 })

  const respawn = death.tick + deploy
  assert.equal(at(horde, respawn).guards[0].spawnedAt, respawn)
  expectAction(at(horde, respawn + 1), faction.enemy, 1, 0)
  const impact = at(horde, outgoing.impact)
  assert.equal(impact.guards[0].hp, 20)
  assert.equal(impact.arrows.some(shot => shot.faction === faction.player), false)
})

test('a mixed archer uses its secondary melee power and wall damage at an intact flank', () => {
  const keep = { x: 0, y: 0, maxHp: 120 }
  const fort = enclose(keep, 0, 0, 100)
  const horde = battle([], [bow, strike], { buildings: [keep], fort })
  spawn(horde, mixed, -104, 0)
  expectAction(at(horde, 1), faction.player, 1, 0)
  const hit = at(horde, 6)
  assert.equal(hit.wallHp[fort.walls.findIndex(wall => wall.x === -90 && wall.y === 0)], fort.maxHp - strike.wallDamage)
  assert.equal(hit.hp[0], keep.maxHp)
  assert.deepEqual(hit.arrows, [])
})

test('training keeps mixed powers in order and leaves the heal timing intact', () => {
  const archer = unitFor('humans', unit.archer)
  const slowBow = { ...bow, ticks: 28 }
  const infantry = unitFor('humans', unit.infantry)
  const ranks = { ...baseRanks, swords: maxRank, volley: maxRank, longbows: maxRank }
  const trainedBow = trainUnit({ ...archer, powers: [mend, bow, slowBow] }, ranks)
  const trainedSword = trainUnit({ ...infantry, powers: [mend, strike] }, ranks)
  assert.deepEqual(trainedBow.powers, [mend, { ...bow, ticks: 5 }, { ...slowBow, ticks: 8 }])
  assert.equal(trainedBow.structureRangeBonus, 8 * maxRank)
  assert.deepEqual(trainedSword.powers, [mend, { ...strike, ticks: 6 }])
})

test('mixed fliers on both sides land before starting their selected melee power', () => {
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) =>
    Math.abs(center(flat, index).x) < 48 ? ground.water : ground.grass)
  const terrain = { cells, trail: [] }
  const powers = [mend, strike]
  const flight = { body: { ...body, speed: 5 }, movement: { kind: 'flight', altitude: 34 } }
  for (const owner of [faction.player, faction.enemy]) {
    const player = owner === faction.player
    const flier = guard(mixed, -68, 0, powers)
    Object.assign(flier.creature, flight, { behavior: { kind: 'defend', aggro: 160, leash: 155 } })
    const horde = battle(player ? [guard(inert, 66, 0, [passive])] : [flier], powers, { terrain }, flight)
    spawn(horde, player ? mixed : inert, player ? -68 : 66, 0)
    let crossed = false
    let landed = false
    for (let tick = 1; tick <= 65; tick++) {
      const frame = at(horde, tick)
      const airborne = player ? frame.airborne.length > 0 : frame.guards[0].airborne
      if (airborne) {
        crossed = true
        assert.equal(action(frame, owner).age, -1)
      }
      if (action(frame, owner).age === 0) {
        assert.ok(crossed)
        assert.ok(!airborne)
        expectAction(frame, owner, 1, 0)
        assert.ok((player ? frame.data[0] : frame.guards[0].x) >= 48)
        assert.ok(at(horde, tick + strike.impactTick).damage.some(hit => hit.amount === strike.damage))
        landed = true
        break
      }
    }
    assert.ok(landed, `Missing grounded strike from owner ${owner}`)
  }
})

function river(bridge) {
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
    const { x, y } = center(flat, index)
    return Math.abs(x) < 48 && !(bridge && y < -72) ? ground.water : ground.grass
  })
  return { cells, trail: [] }
}

function scout(x, y, powers, movement) {
  const post = guard(mixed, x, y, powers)
  Object.assign(post.creature, movement, { behavior: { kind: 'defend', aggro: 170, leash: 180 } })
  return post
}

test('a live-target landing retry advances past two stalled firing pads in a bounded pass', () => {
  const goal = { x: 0, y: 0 }, range = { min: 8, max: 75 }
  const pads = Array.from({ length: 8 }, (_, i) => ({ x: 12, y: -30 + i * 6 }))
  const open = [pads[0], pads[2], pads[4]]
  const nav = navigation(flat, (x, y) => pads.some(p => p.x === x && p.y === y), () => true)
  const search = landingSearch()
  const attempted = []
  let previous, result
  for (let tick = 0; tick < 30 && !result; tick++) {
    let checks = 0
    const landing = nav.flightLanding(0, -6, goal, range, body.radius, tick, previous, (x, y) => {
      checks++
      return (tick < 5 ? [pads[4]] : open).some(p => p.x === x && p.y === y)
    }, search)
    assert.ok(checks <= 32)
    if (landing && landing !== previous) attempted.push(landing.point)
    if (landing?.point.y === pads[2].y) result = landing
    previous = landing && !blockedLanding(search, previous?.point, landing.point, 20, tick) ? landing : undefined
  }
  assert.deepEqual(result, { point: pads[2], firing: true })
  assert.deepEqual(attempted, [pads[4], pads[0], pads[2]])
})

test('a live-target landing retry reaches a newly free dry pad as the target moves', () => {
  const range = { min: 8, max: 45 }
  const firing = Array.from({ length: 8 }, (_, i) => ({ x: 12, y: -30 + i * 6 }))
  const dry = { x: 54, y: 0 }
  const pads = [...firing, dry]
  const nav = navigation(flat, (x, y) => pads.some(p => p.x === x && p.y === y), () => true)
  const search = landingSearch()
  let previous, result
  for (let tick = 0; tick < 15 && !result; tick++) {
    const goal = { x: tick / 10, y: 0 }
    const open = tick < 5 ? firing[0] : tick >= 8 ? dry : undefined
    let checks = 0
    const landing = nav.flightLanding(0, -6, goal, range, body.radius, tick, previous, (x, y) => {
      checks++
      return x === open?.x && y === open?.y
    }, search)
    assert.ok(checks <= 32)
    if (tick >= 5 && landing) result = landing
    previous = landing && !blockedLanding(search, previous?.point, landing.point, 20, tick) ? landing : undefined
  }
  assert.deepEqual(result, { point: dry, firing: false })
})

for (const [label, owner] of Object.entries(faction)) {
  const player = owner === faction.player
  test(`${label}: a radius-13.5 mixed unit reaches its target through a standard gate off axis`, () => {
    const keep = { x: 0, y: 0, maxHp: 120 }
    const fort = enclose(keep, 0, 0, 100)
    const powers = [mend, strike]
    const walker = { body: { ...body, radius: 13.5, speed: 4 } }
    const start = { x: 24, y: player ? 132 : 57 }
    const horde = battle(player ? [] : [scout(start.x, start.y, powers, walker)], powers, { buildings: [keep], fort }, walker)
    spawn(horde, player ? mixed : inert, player ? start.x : 0, 132)
    let crossed = false
    let frame = horde.snapshot()
    while (frame.tick < 65 && !frame.damage.length) {
      frame = at(horde, frame.tick + 1)
      const { x, y } = player ? { x: frame.data[0], y: frame.data[1] } : frame.guards[0]
      assert.ok(fort.walls.every(wall => !overlaps(wall, x, y, walker.body.radius)))
      if (Math.abs(y - fort.gate.y) < walker.body.speed) {
        assert.ok(Math.abs(x - fort.gate.x) <= 4.5)
        crossed = true
      }
    }
    assert.ok(crossed)
    if (player) assert.equal(frame.hp[0], keep.maxHp - strike.damage)
    else assert.ok(frame.damage.some(hit => hit.amount === strike.damage && hit.kind === 'incoming'))
    assert.ok(frame.wallHp.every(hp => hp === fort.maxHp))
  })

  for (const crossing of player ? ['none', 'within reach'] : ['none', 'within reach', 'outside leash']) {
    const bridge = crossing !== 'none'
    const result = crossing === 'within reach' ? 'uses a bridge to heal'
      : crossing === 'outside leash' ? 'pursues melee when the bridge is beyond its leash'
      : 'pursues melee when the river has no bridge'
    test(`${label}: a combat medic ${result}`, () => {
      const powers = [mend, strike]
      const walker = { body: { ...body, speed: 4 } }
      const guards = player
        ? [guard(harasser, 64, -32, [wound]), guard(inert, -64, 54, [passive])]
        : [scout(-64, 0, powers, walker), guard(inert, 64, 0, [passive])]
      if (crossing === 'outside leash') guards[0].creature.behavior = { ...guards[0].creature.behavior, leash: 108 }
      const horde = battle(guards, powers, { terrain: river(bridge), buildings: [{ ...flat.buildings[0], x: -285 }] }, walker)
      spawn(horde, player ? inert : harasser, 64, player ? 0 : -32)
      assert.ok(at(horde, 4).damage.some(hit => hit.amount === wound.damage))
      if (player) spawn(horde, mixed, -64, 0)
      else spawn(horde, inert, -64, 54)

      const end = at(horde, 17)
      const y = player ? end.data[stride + 1] : end.guards[0].y
      if (crossing === 'within reach') {
        assert.ok(y < -20)
        let healed = false
        for (let tick = end.tick + 1; tick <= 110 && !healed; tick++) {
          healed = at(horde, tick).unitHeals.some(heal => heal.faction === owner && heal.x === 64)
        }
        const frame = horde.snapshot()
        const position = player ? [frame.data[stride], frame.data[stride + 1]] : frame.guards[0]
        assert.ok(healed, `Medic ended at ${JSON.stringify(position)}`)
      } else {
        assert.ok(y > 20)
        assert.ok(at(horde, 20).damage.some(hit => hit.amount === strike.damage && hit.y > 30))
      }
    })
  }

  for (const scenario of ['approach', 'retreat', 'trapped']) {
    test(`${label}: a mixed archer can ${scenario === 'trapped' ? 'fall back to melee when trapped' : scenario + ' to shoot'}`, () => {
      const powers = [{ ...bow, retreatSpeed: 3 }, strike]
      const walker = { body: { ...body, speed: 4 } }
      const target = scenario === 'approach' ? 110 : scenario === 'retreat' ? -30 : 15
      const start = scenario === 'trapped' ? -6 : scenario === 'retreat' ? -54 : 0
      const terrain = { trail: [], cells: Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
        const { x, y } = center(flat, index)
        if (scenario === 'retreat' && x < -60) return ground.water
        if (scenario === 'trapped' && (x < -12 || x > 24 || Math.abs(y) >= 12)) return ground.water
        return ground.grass
      }) }
      const guards = player ? [guard(inert, target, 0, [passive])] : [scout(start, 0, powers, walker)]
      const horde = battle(guards, powers, { terrain }, walker)
      spawn(horde, player ? mixed : inert, player ? start : target, 0)
      let started = false
      for (let tick = 1; tick <= 35; tick++) {
        const frame = at(horde, tick)
        if (action(frame, owner).age !== 0) continue
        expectAction(frame, owner, scenario === 'trapped' ? 1 : 0, 0)
        const x = player ? frame.data[0] : frame.guards[0].x
        if (scenario === 'approach') assert.ok(x > 0)
        if (scenario === 'retreat') {
          const y = player ? frame.data[1] : frame.guards[0].y
          assert.ok(Math.abs(y) > 20)
          assert.ok(Math.hypot(target - x, y) >= 2 * body.radius + bow.resumeRange)
        }
        if (scenario === 'trapped') assert.ok(x > start)
        const impact = at(horde, tick + (scenario === 'trapped' ? strike.impactTick : bow.impactTick))
        assert.ok(impact.damage.some(hit => hit.amount === (scenario === 'trapped' ? strike.damage : bow.damage)))
        started = true
        break
      }
      assert.ok(started, `Missing ${scenario} action`)
    })
  }

  test(`${label}: a bow that can shoot in flight backs out to its resume range`, () => {
    const flight = { movement: { kind: 'flight', airStrike: true, altitude: 34 } }
    const arrow = { ...bow, retreatSpeed: 3 }
    for (const powers of [[arrow], [arrow, mend]]) {
      const horde = battle(player ? [guard(inert, 20, 0, [passive])] : [scout(0, 0, powers, flight)], powers, {}, flight)
      spawn(horde, player ? mixed : inert, player ? 0 : 20, 0)
      const first = at(horde, 1)
      assert.ok(player ? first.airborne.includes(0) : first.guards[0].airborne)
      assert.equal(action(first, owner).age, -1)

      let fired = first
      while (!fired.arrows.length && fired.tick < 30) fired = at(horde, fired.tick + 1)
      assert.equal(fired.arrows.length, 1)
      const [shot] = fired.arrows
      assert.equal(shot.faction, owner)
      assert.equal(shot.sourceElevation, flight.movement.altitude)
      assert.ok(20 - shot.x - 2 * body.radius >= arrow.resumeRange)
      assert.ok(at(horde, shot.impact).damage.some(hit => hit.tick === shot.impact && hit.amount === arrow.damage))
    }
  })

  for (const [motion, target] of [['approach', 37], ['retreat', 33]]) {
    test(`${label}: an airborne bow can ${motion} into a firing band narrower than one step`, () => {
      const flight = {
        body: { ...body, speed: 4 },
        movement: { kind: 'flight', airStrike: true, altitude: 34 },
      }
      const arrow = { ...bow, minRange: 25, resumeRange: 26, trigger: 27, retreatSpeed: 4 }
      for (const powers of [[arrow], [mend, arrow]]) {
        const horde = battle(player ? [guard(inert, target, 0, [passive])] : [scout(0, 0, powers, flight)], powers, {}, flight)
        spawn(horde, player ? mixed : inert, player ? 0 : target, 0)
        const start = at(horde, 2)
        const power = powers.indexOf(arrow)
        expectAction(start, owner, power, 0)
        const launched = at(horde, start.tick + actionFrame(arrow))
        const [shot] = launched.arrows
        assert.equal(launched.arrows.length, 1)
        assert.equal(shot.faction, owner)
        assert.equal(shot.sourceElevation, flight.movement.altitude)
        const gap = Math.hypot(target - shot.x, shot.y) - 2 * body.radius
        assert.ok(gap >= (motion === 'retreat' ? arrow.resumeRange : arrow.minRange) && gap <= arrow.trigger)
        assert.ok(at(horde, shot.impact).damage.some(hit => hit.tick === shot.impact && hit.amount === arrow.damage))
      }
    })
  }

  test(`${label}: an interrupt uses the victim’s current power release frame`, () => {
    const bell = settlementUnit('humans', unit.legendary)
    for (const beforeRelease of [true, false]) {
      const cutoff = player ? 10 : bell.powers[0].impactTick
      const primary = { ...mend, impactTick: cutoff + (beforeRelease ? -5 : 5), ticks: 50 }
      const secondary = { ...strike, trigger: 20, impactTick: cutoff + (beforeRelease ? 5 : -5), ticks: 50 }
      const powers = [primary, secondary]
      const mauler = guard(harasser, 18, 0, [{ ...wound, impactTick: cutoff }])
      mauler.creature.combatRole = role.mauler
      const horde = battle(player ? [mauler] : [guard(mixed, 0, 0, powers)], powers,
        player ? {} : { roster: [unit.legendary] })
      spawn(horde, player ? mixed : unit.legendary, player ? 0 : 30, 0)
      expectAction(at(horde, 1), owner, 1, 0)
      const contact = at(horde, cutoff + 1)
      assert.equal(action(contact, owner).age, beforeRelease ? -1 : cutoff)
      assert.equal(contact.effects.some(effect => effect.kind === 'disrupt' && effect.tick === contact.tick), beforeRelease)
      assert.equal(contact.damage.some(hit => hit.amount === secondary.damage), !beforeRelease)
    }
  })

  test(`${label}: an immune mixed single strike only shows a deflection`, () => {
    const powers = [mend, { ...strike, trigger: 20, profile: 'siege' }]
    const armored = guard(inert, 18, 0, [passive])
    armored.creature.body = { ...body, armor: 'armored' }
    const horde = battle(player ? [armored] : [guard(mixed, 0, 0, powers)], powers,
      player ? {} : { roster: [unit.infantryVeteran] })
    spawn(horde, player ? mixed : unit.infantryVeteran, player ? 0 : 22, 0)
    const impact = at(horde, 6)
    assert.equal(impact.deflections.length, 1)
    assert.ok(impact.damage.every(hit => hit.flash !== owner))
    assert.equal(impact.powerImpacts, undefined)
  })

  for (const attack of [strike, { ...strike, shape: 'forwardCircle', areaRadius: 26 }]) {
    test(`${label}: released ${attack.shape} survives a power switch and skipped snapshots`, () => {
      const powers = [mend, attack]
      const attacker = guard(mixed, 0, 0, powers)
      const sweep = attack.shape === 'forwardCircle'
      const flight = sweep ? { movement: { kind: 'flight', airStrike: true, altitude: 34 } } : undefined
      Object.assign(attacker.creature, flight)
      const horde = battle(player
        ? [guard(inert, 18, 0, [passive]), guard(harasser, 0, -55, [wound])]
        : [attacker, guard(inert, 0, -23, [passive])], powers, {}, flight)
      spawn(horde, player ? inert : harasser, 0, player ? -23 : -55)
      spawn(horde, player ? mixed : inert, player ? 0 : 18, 0)

      const before = at(horde, 5)
      assert.equal(before.powerImpacts, undefined)
      expectAction(before, owner, 1, 4)
      if (sweep) assert.ok(player ? before.airborne.includes(stride) : before.guards[0].airborne)
      for (let elapsed = 0; elapsed < 3; elapsed++) horde.advance()
      const coalesced = structuredClone(horde.snapshot())
      expectAction(coalesced, owner, 0, sweep ? -1 : 1)
      if (!sweep) {
        assert.equal(coalesced.powerImpacts, undefined)
        const contacts = coalesced.damage.filter(hit => hit.flash === owner)
        assert.deepEqual(contacts, [{ kind: player ? 'melee' : 'incoming', x: 13.5, y: 0, tick: 6, amount: strike.damage, flash: owner }])
        return
      }
      assert.equal(coalesced.powerImpacts.length, 1)
      const [effect] = coalesced.powerImpacts
      assert.deepEqual(effect, {
        kind: attack.shape, tick: 6, faction: owner, x: 26, y: 0, feetY: 0, radius: attack.areaRadius, upfield: false,
      })
      assert.ok(coalesced.damage.some(hit => hit.tick === effect.tick && hit.amount === attack.damage && hit.y === effect.y))
      assert.ok(ringRow(effect.radius) >= ring.v)
      assert.equal(ringFrame(coalesced.tick - effect.tick, { impactTick: 0 }), 4)
      const expiry = effect.tick + powerImpactTicks[effect.kind]
      assert.deepEqual(at(horde, expiry - 1).powerImpacts, [effect])
      assert.equal(at(horde, expiry).powerImpacts, undefined)
      assert.deepEqual(coalesced.powerImpacts, [effect])
    })
  }

  test(`${label}: a two-heal flier lands after losing its only patient above water`, () => {
    const powers = [mend, { ...mend, trigger: 12, amount: 4 }]
    const flight = { body: { ...body, speed: 5 }, movement: { kind: 'flight', altitude: 34 } }
    const patient = guard(inert, 64, 0, [passive])
    patient.creature.body = { ...body, maxHp: 25 }
    const horde = battle(player ? [guard(harasser, 64, -32, [wound])] : [scout(-64, 0, powers, flight), patient],
      powers, { terrain: river(false) }, flight)
    spawn(horde, player ? inert : harasser, 64, player ? 0 : -32)
    assert.ok(at(horde, 4).damage.some(hit => hit.amount === wound.damage))
    if (player) spawn(horde, mixed, -64, 0)
    const air = at(horde, 12)
    assert.ok(player ? air.airborne.includes(stride) : air.guards[0].airborne)
    if (player) {
      horde.erase({ x: 64, y: 0 })
      spawn(horde, inert, -54, 0)
    } else spawn(horde, harasser, 64, 32)
    const noPatient = at(horde, 16)
    if (!player) assert.equal(noPatient.guards[1].hp, 0)
    assert.ok(player ? noPatient.airborne.includes(0) : noPatient.guards[0].airborne)
    const landed = at(horde, 38)
    assert.ok(player ? !landed.airborne.length : !landed.guards[0].airborne)
    assert.ok((player ? landed.data[0] : landed.guards[0].x) < -48)
    if (player) assert.ok(Math.hypot(landed.data[0] + 54, landed.data[1]) >= 2 * body.radius)
    assert.deepEqual(landed.unitHeals, [])
  })

  test(`${label}: a flier lands to heal a live patient after a crowd blocks transit`, () => {
    const powers = [{ ...mend, trigger: 126 }, mend]
    const flight = { body: { ...body, speed: 5 }, movement: { kind: 'flight', altitude: 34 } }
    const home = { x: -78, y: 6 }, patient = { x: 66, y: 6 }
    const north = { x: 66, y: -30 }, alternate = { x: -54, y: 42 }
    const crowd = Array.from({ length: 10 }, (_, i) => ({ x: -30, y: -54 + i * 12 }))
    const farPads = [
      { x: -6, y: -30 }, { x: 18, y: -30 }, { x: 42, y: -30 },
      { x: 54, y: 6 }, { x: 18, y: 30 }, { x: 42, y: 30 },
    ]
    const pads = [home, patient, north, alternate, ...crowd, ...farPads]
    const terrain = { trail: [], cells: Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
      const { x, y } = center(flat, index)
      return pads.some(pad => pad.x === x && pad.y === y) ? ground.grass : ground.water
    }) }
    const horde = battle(player ? [guard(harasser, north.x, north.y, [{ ...wound, ticks: 200 }])]
      : [scout(home.x, home.y, powers, flight), guard(inert, patient.x, patient.y, [passive])], powers, { terrain, roster: [...flat.roster, airBlocker] }, flight)
    spawn(horde, player ? inert : harasser, patient.x, player ? patient.y : north.y)
    assert.ok(at(horde, 4).damage.some(hit => hit.amount === wound.damage))
    if (player) spawn(horde, mixed, home.x, home.y)
    const airborne = frame => player ? frame.airborne.includes(stride) : frame.guards[0].airborne
    assert.ok(airborne(at(horde, 8)))
    addAirCrowd(horde, crowd)
    const beforeCrowd = horde.snapshot().count
    for (const { x, y } of crowd) spawn(horde, inert, x, y)
    assert.equal(horde.snapshot().count, beforeCrowd + crowd.length)

    let frame = horde.snapshot()
    while (frame.tick < 90 && !frame.unitHeals.length) {
      frame = at(horde, frame.tick + 1)
      if (airborne(frame)) assert.equal(action(frame, owner).age, -1)
      if (!player) assert.ok(frame.guards[1].hp > 0)
    }
    const position = player ? { x: frame.data[stride], y: frame.data[stride + 1] } : frame.guards[0]
    assert.equal(position.x, alternate.x)
    assert.equal(position.y, alternate.y)
    assert.ok(!airborne(frame))
    assert.deepEqual(frame.unitHeals, [{ ...patient, amount: powers[0].amount, tick: frame.tick, faction: owner }])
  })

  for (const blockage of ['none', 'endpoint', 'transit']) {
    const blocked = blockage === 'endpoint', transit = blockage === 'transit'
    const result = transit ? 'switches pads when a crowd blocks transit'
      : blocked ? 'finds a dry pad after its blocker leaves' : 'finds the only open dry pad'
    test(`${label}: a stranded flier ${result}`, () => {
      const powers = [mend, { ...mend, trigger: 12, amount: 4 }]
      const flight = { body: { ...body, speed: 5 }, movement: { kind: 'flight', altitude: 34 } }
      const home = { x: -66, y: 6 }, patient = { x: 66, y: 6 }
      const alternate = { x: blocked || transit ? -18 : 6, y: transit ? 42 : 30 }
      const north = { x: 66, y: -30 }, south = { x: 66, y: 42 }
      const crowd = transit ? [-6, 6, 18].map(y => ({ x: -42, y })) : [home]
      const pads = [home, patient, alternate, north, ...crowd, ...(player ? [] : [south])]
      const terrain = { trail: [], cells: Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
        const { x, y } = center(flat, index)
        return pads.some(pad => pad.x === x && pad.y === y) ? ground.grass : ground.water
      }) }
      const injured = guard(inert, patient.x, patient.y, [passive])
      injured.creature.body = { ...body, maxHp: 25 }
      const horde = battle(player ? [guard(harasser, north.x, north.y, [{ ...wound, ticks: 200 }])]
        : [scout(home.x, home.y, powers, flight), injured], powers, { terrain, roster: [...flat.roster, airBlocker] }, flight)
      spawn(horde, player ? inert : harasser, 66, player ? 6 : -30)
      assert.ok(at(horde, 4).damage.some(hit => hit.amount === wound.damage))
      if (player) spawn(horde, mixed, home.x, home.y)
      const airborne = frame => player ? frame.airborne.some(i => frame.data[i + 5] === mixed) : frame.guards[0].airborne
      assert.ok(airborne(at(horde, 12)))
      if (transit) addAirCrowd(horde, crowd)
      const beforeCrowd = horde.snapshot().count
      for (const { x, y } of crowd) spawn(horde, inert, x, y)
      assert.equal(horde.snapshot().count, beforeCrowd + crowd.length)
      if (blocked) spawn(horde, inert, alternate.x, alternate.y)
      if (player) horde.erase(patient)
      else spawn(horde, harasser, south.x, south.y)
      const lost = at(horde, transit ? 17 : 16)
      if (!player) assert.equal(lost.guards[1].hp, 0)
      assert.ok(airborne(lost))
      const count = lost.count
      spawn(horde, inert, patient.x, patient.y)
      assert.equal(horde.snapshot().count, count + 1)

      if (blocked) {
        assert.ok(airborne(at(horde, 64)))
        horde.erase({ x: alternate.x, y: alternate.y + eraserRadius - 1 })
        assert.ok(airborne(horde.snapshot()))
      }
      let landed = at(horde, transit ? lost.tick : 100)
      while (transit && landed.tick < 80 && airborne(landed)) landed = at(horde, landed.tick + 1)
      assert.ok(!airborne(landed))
      if (player) {
        const i = landed.data.findIndex((value, i) => i % stride === 5 && value === mixed) - 5
        assert.ok(i >= 0)
        assert.deepEqual(Array.from(landed.data.slice(i, i + 2)), [alternate.x, alternate.y])
      } else {
        const { x, y } = landed.guards[0]
        assert.deepEqual({ x, y }, alternate)
      }
      assert.deepEqual(landed.unitHeals, [])
    })
  }
}

test('a combat medic strikes the hut blocking its patient and heals after demolition', () => {
  const breach = { ...strike, trigger: 1 }
  const hut = { x: 0, y: 6, kind: 'hut', maxHp: 2 * breach.damage }
  const terrain = { trail: [], cells: Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) =>
    center(flat, index).y === hut.y ? ground.grass : ground.water) }
  const horde = battle([guard(harasser, 88, hut.y, [wound])], [mend, breach],
    { terrain, buildings: [hut, flat.buildings[0]] }, { body: { ...body, speed: 4 } })
  spawn(horde, inert, 64, hut.y)
  assert.ok(at(horde, 4).damage.some(hit => hit.amount === wound.damage))
  spawn(horde, mixed, -64, hut.y)
  let frame = horde.snapshot()
  while (frame.tick < 25 && frame.hp[0] === hut.maxHp) frame = at(horde, frame.tick + 1)
  assert.equal(frame.hp[0], breach.damage)
  const distance = Math.hypot(frame.data[stride] - hut.x, frame.data[stride + 1] - hut.y)
  const contact = strongholds.hut.radius + body.radius
  assert.ok(distance >= contact && distance <= contact + breach.trigger)
  while (frame.tick < 80 && !frame.unitHeals.length) frame = at(horde, frame.tick + 1)
  assert.equal(frame.hp[0], 0)
  assert.ok(frame.unitHeals.some(heal => heal.faction === faction.player && heal.x === 64))
})

test('a mixed ground unit clears a hut from the gate route before moving on the keep', () => {
  const keep = { x: 0, y: 0, maxHp: 120 }
  const fort = enclose(keep, 0, 0, 100)
  const hut = { x: 0, y: 135, kind: 'hut', maxHp: 2 * strike.damage }
  const walker = { body: { ...body, radius: 13.5, speed: 4 } }
  const horde = battle([], [mend, strike], { buildings: [keep, hut], fort }, walker)
  spawn(horde, mixed, 24, 195)
  let frame = horde.snapshot()
  while (frame.tick < 100 && frame.hp[0] === keep.maxHp) {
    frame = at(horde, frame.tick + 1)
    const [x, y] = frame.data
    if (frame.hp[1]) {
      assert.ok(Math.hypot(x - hut.x, y - hut.y) >= strongholds.hut.radius + walker.body.radius)
      assert.ok(y > fort.gate.y)
    }
  }
  assert.deepEqual(frame.hp, [keep.maxHp - strike.damage, 0])
  assert.ok(frame.wallHp.every(hp => hp === fort.maxHp))
})

test('a radius-13.5 medic walks around a standing hut to heal through the gate', () => {
  const keep = { x: 0, y: 0, maxHp: 120 }
  const fort = enclose(keep, 0, 0, 100)
  const hut = { x: 24, y: 156, kind: 'hut', maxHp: 120 }
  const walker = { body: { ...body, radius: 13.5, speed: 4 } }
  const powers = [mend, { ...mend, trigger: 12, amount: 4 }]
  const medic = scout(24, 200, powers, walker)
  const patient = guard(inert, 0, 54, [passive])
  const horde = battle([medic, patient], powers,
    { buildings: [keep, hut], fort, roster: [...flat.roster, unit.archer] })
  const archer = { x: 0, y: 108 }
  spawn(horde, unit.archer, archer.x, archer.y)
  let frame = horde.snapshot()
  while (frame.tick < 30 && frame.guards[1].hp === body.maxHp) frame = at(horde, frame.tick + 1)
  const injury = body.maxHp - frame.guards[1].hp
  assert.ok(injury > 0)
  assert.deepEqual({ x: frame.guards[0].x, y: frame.guards[0].y }, { x: medic.x, y: medic.y })
  horde.erase(archer)

  let crossed = false
  while (frame.tick < 110 && !frame.unitHeals.length) {
    frame = at(horde, frame.tick + 1)
    const { x, y } = frame.guards[0]
    assert.ok(Math.hypot(x - hut.x, y - hut.y) >= strongholds.hut.radius + walker.body.radius)
    assert.ok(fort.walls.every(wall => !overlaps(wall, x, y, walker.body.radius)))
    if (Math.abs(y - fort.gate.y) < walker.body.speed) {
      assert.ok(Math.abs(x - fort.gate.x) <= 4.5)
      crossed = true
    }
  }
  assert.ok(crossed, `Medic ended at (${frame.guards[0].x}, ${frame.guards[0].y})`)
  const amount = Math.min(mend.amount, injury)
  assert.deepEqual(frame.unitHeals, [{ x: patient.x, y: patient.y, amount, tick: frame.tick, faction: faction.enemy }])
  assert.deepEqual(frame.hp, [keep.maxHp, hut.maxHp])
  assert.ok(frame.wallHp.every(hp => hp === fort.maxHp))
})

test('a mixed defender finds its previously unreachable patient after a live breach', () => {
  const keep = { x: 0, y: 0, maxHp: 120 }
  const fort = { ...enclose(keep, 0, 0, 1), materials: { rampart: 'wood', gate: 'wood' } }
  const terrain = { trail: [], cells: Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) =>
    Math.abs(center(flat, index).y) < 12 ? ground.grass : ground.water) }
  const powers = [mend, { ...mend, trigger: 12, amount: 4 }]
  const walker = { body: { ...body, speed: 4 } }
  const medic = scout(-60, 0, powers, walker)
  const patient = guard(inert, -204, 0, [passive])
  const horde = battle([medic, patient], [strike, bow],
    { terrain, buildings: [keep], fort, roster: [...flat.roster, unit.infantry] })
  spawn(horde, harasser, -226, 0)
  assert.ok(at(horde, 4).damage.some(hit => hit.amount === wound.damage))
  horde.erase({ x: -226, y: 0 })
  const waiting = at(horde, 17)
  assert.equal(waiting.guards[0].x, -60)
  assert.deepEqual(waiting.unitHeals, [])
  spawn(horde, unit.infantry, -103, 0)
  const section = fort.walls.findIndex(wall => wall.x === -90 && wall.y === 0)
  let frame = horde.snapshot()
  while (frame.tick < 35 && frame.wallHp[section]) frame = at(horde, frame.tick + 1)
  assert.equal(frame.wallHp[section], 0)
  horde.erase({ x: -103, y: 0 })
  frame = at(horde, frame.tick + 4)
  assert.ok(frame.guards[0].x < -60)
  while (frame.tick < 95 && !frame.unitHeals.length) frame = at(horde, frame.tick + 1)
  assert.ok(frame.unitHeals.some(heal => heal.faction === faction.enemy && heal.x === -204))
})


test('waiting mixed defenders discover new enemies on different staggered ticks', () => {
  const powers = [mend, strike]
  const horde = battle([guard(mixed, -60, 0, powers), guard(mixed, 60, 0, powers)], powers)
  assert.deepEqual(at(horde, 1).guards.map(guard => guard.attackTick), [-1, -1])
  spawn(horde, inert, -42, 0)
  spawn(horde, inert, 42, 0)
  assert.deepEqual(at(horde, 3).guards.map(guard => guard.attackTick), [-1, -1])
  assert.deepEqual(at(horde, 4).guards.map(guard => guard.attackTick), [-1, 0])
  assert.deepEqual(at(horde, 5).guards.map(guard => guard.attackTick), [0, 1])
})

test('waiting mixed player medics discover a newly wounded ally on different staggered ticks', () => {
  const powers = [{ ...mend, trigger: 30 }, { ...mend, trigger: 24 }]
  const horde = battle([guard(harasser, 0, -57, [{ ...wound, impactTick: 1 }])], powers)
  spawn(horde, mixed, -14, 0)
  spawn(horde, mixed, 14, 0)
  spawn(horde, inert, 0, -25)
  const ages = frame => [frame.data[4], frame.data[stride + 4]]
  assert.deepEqual(ages(at(horde, 1)), [-1, -1])
  const wounded = at(horde, 2)
  assert.ok(wounded.damage.some(hit => hit.amount === wound.damage))
  assert.deepEqual(ages(wounded), [-1, -1])
  assert.deepEqual(ages(at(horde, 3)), [-1, 0])
  assert.deepEqual(ages(at(horde, 4)), [0, 1])
})
