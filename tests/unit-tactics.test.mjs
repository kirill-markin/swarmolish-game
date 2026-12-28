import assert from 'node:assert/strict'
import test from 'node:test'
import { biomeId } from '../src/content/biomes.ts'
import { ground } from '../src/content/ground.ts'
import { bolt } from '../src/content/buildings.ts'
import { settlementUnit } from '../src/content/creatures.ts'
import { materialId } from '../src/content/materials.ts'
import { unit, unitFor } from '../src/content/units.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { center, tile } from '../src/terrain.ts'
import { siteSpec, stride } from '../src/world.ts'

const flat = {
  seed: 1, version: 1, number: 12, width: 648, height: 480,
  race: 'humans', playerRace: 'humans', biome: biomeId.grassland, buildings: [], towers: [], guards: [],
}

function post(id, x = 0, y = 0) {
  const creature = settlementUnit('humans', id)
  return { x, y, creature: { ...creature, behavior: { ...creature.behavior, aggro: 0, leash: 0 } } }
}

function spawn(horde, id, x, y = 0) {
  horde.select(id)
  horde.spawn({ x, y })
}

function until(horde, limit, predicate) {
  for (let t = 0; t <= limit; t++) {
    const frame = horde.snapshot()
    if (predicate(frame)) return frame
    horde.advance()
  }
  assert.fail('Battle did not reach the expected state')
}

test('Peasants of both armies use an ally on the opposite side to double damage', () => {
  for (const flank of [false, true]) {
    const horde = createHorde({ ...flat, guards: [post(unit.engineer)] }, 1)
    spawn(horde, unit.worker, -11.5)
    if (flank) spawn(horde, unit.worker, 11.5)
    const attack = until(horde, 12, frame => frame.hits > 0)
    assert.deepEqual(attack.damage.map(hit => hit.amount), flank ? [4, 4] : [2])
    assert.equal(attack.effects.some(effect => effect.kind === 'rush'), flank)

    const guards = [{ ...post(unit.worker, -11.5), creature: settlementUnit('humans', unit.worker) }]
    if (flank) guards.push({ x: 11.5, y: 0, creature: settlementUnit('humans', unit.worker) })
    const defense = createHorde({ ...flat, guards }, 1)
    spawn(defense, unit.engineer, 0)
    const counter = until(defense, 12, frame => frame.damage.some(hit => hit.kind === 'incoming'))
    assert.deepEqual(counter.damage.map(hit => hit.amount), flank ? [4, 4] : [2])
  }
})

test('Peasants deal two damage to wood, three from opposite sides, and none to masonry', () => {
  for (const [material, flank, damage] of [
    [materialId.wood, false, [2]],
    [materialId.wood, true, [3, 3]],
    [materialId.brick, true, []],
    [materialId.stone, true, []],
  ]) {
    const horde = createHorde({ ...flat, buildings: [{ x: 0, y: 0, kind: 'hut', material, maxHp: 100 }] }, 1)
    spawn(horde, unit.worker, -33)
    if (flank) spawn(horde, unit.worker, 33)
    const frame = until(horde, 12, snapshot => snapshot.tick === 12)
    assert.deepEqual(frame.damage.map(hit => hit.amount), damage)
    assert.equal(frame.effects.some(effect => effect.kind === 'rush'), flank && damage.length > 0)
  }
})

test('an airborne Kite cannot hide a grounded ally at the Peasant flank', () => {
  const defender = post(unit.engineer, -8)
  defender.creature.body = { ...defender.creature.body, radius: 4.5 }
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
    const { x, y } = center(flat, index)
    return x === 18 && y === -6 ? ground.water : ground.grass
  })
  for (const support of [false, true]) {
    const horde = createHorde({ ...flat, guards: [defender], terrain: { cells, trail: [] } }, 1)
    spawn(horde, unit.worker, -18.5)
    if (support) spawn(horde, unit.worker, -3.5, 6.7)
    until(horde, 9, frame => frame.tick === 9)
    spawn(horde, unit.flier, 4.8, -.5)
    horde.advance()
    const before = horde.snapshot()
    assert.deepEqual(before.airborne, [(support ? 2 : 1) * stride])
    assert.equal(before.hits, 0)
    horde.advance()
    assert.equal(horde.snapshot().damage[0].amount, support ? 4 : 2)
  }
})

test('Kiln Breaker exposes a target for a rear Cinderblade strike', () => {
  const horde = createHorde({ ...flat, playerRace: 'demons', guards: [post(unit.engineer)] }, 1)
  spawn(horde, unit.infantryElite, -17)
  const mark = until(horde, 12, frame => frame.hits > 0)
  assert.deepEqual(mark.damage.map(hit => hit.amount), [16])
  assert.ok(mark.effects.some(effect => effect.kind === 'expose'))
  spawn(horde, unit.infantry, 0, -13)
  const followup = until(horde, 10, frame => frame.hits === 2)
  assert.deepEqual(followup.damage.map(hit => hit.amount), [16, 12])
  assert.ok(followup.effects.some(effect => effect.kind === 'rush'))
})

test('player and settlement Arbalists pierce the enemy lined up behind their target', () => {
  const horde = createHorde({
    ...flat, guards: [post(unit.engineer), post(unit.engineer, 15), post(unit.engineer, 0, 15)],
  }, 1)
  spawn(horde, unit.archerElite, -90)
  const pierce = until(horde, 27, frame => frame.hits > 0)
  const hp = settlementUnit('humans', unit.engineer).body.maxHp
  assert.deepEqual(pierce.guards.map(guard => guard.hp), [hp - 19, hp - 10, hp])
  assert.ok(pierce.effects.some(effect => effect.kind === 'rush'))

  const defense = createHorde({ ...flat, guards: [{ x: 0, y: 0, creature: settlementUnit('humans', unit.archerElite) }] }, 1)
  spawn(defense, unit.engineer, 100)
  spawn(defense, unit.engineer, 120)
  const counter = until(defense, 32, frame => frame.damage.some(hit => hit.kind === 'incoming'))
  assert.deepEqual(counter.damage.map(hit => hit.amount), [19, 10])
})

const rampartLane = {
  ...flat, buildings: [{ x: 225, y: 120, maxHp: 1000 }],
  fort: { keep: 0, maxHp: 100, walls: [{ x: 0, y: 0, vertical: true }], gate: { x: 0, y: 36 } },
}

test('a tracked bolt follows its airborne target through a rampart, and pierce needs a clear lane in the same layer', () => {
  const wing = settlementUnit('demons', unit.flier)
  const creature = { ...wing, behavior: { ...wing.behavior, aggro: 0, leash: 200 } }
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
    const { x, y } = center(flat, index)
    return x >= -18 && x <= 42 && y < 0 ? ground.water : ground.grass
  })
  for (const walled of [false, true]) {
    const horde = createHorde({
      ...rampartLane, fort: walled ? rampartLane.fort : undefined, race: 'demons', terrain: { cells, trail: [] },
      guards: [
        { x: -56, y: 0, patrol: [{ x: 65, y: 0 }, { x: -56, y: 0 }], creature },
        { x: 62, y: 0, patrol: [{ x: 40, y: 0 }, { x: 62, y: 0 }], creature },
        post(unit.worker, 38, 5.5),
      ],
    }, 1)
    spawn(horde, unit.archerElite, -120)
    const release = until(horde, 19, frame => frame.arrows.length > 0)
    assert.ok(release.guards[0].x < 0)
    const shot = release.arrows[0]
    const landed = until(horde, shot.flightTicks, frame => frame.tick === shot.impact)
    const [primary, next, ground] = landed.guards
    assert.ok(primary.x > 0 && primary.airborne && next.airborne)
    assert.ok(!ground.airborne)
    assert.deepEqual(landed.wallHp, walled ? [100] : [])
    assert.deepEqual(landed.guards.map(guard => guard.hp), [
      wing.body.maxHp - 19, wing.body.maxHp - (walled ? 0 : 10), settlementUnit('humans', unit.worker).body.maxHp,
    ])
    const [hit] = landed.damage
    assert.deepEqual(landed.damage.map(({ amount, elevation }) => [amount, elevation]),
      walled ? [[19, wing.movement.altitude]] : [[19, wing.movement.altitude], [10, wing.movement.altitude]])
    assert.ok(Math.abs(Math.hypot(hit.x - primary.x, hit.y - primary.y) - wing.body.radius) < .001)
    assert.notEqual(hit.x, shot.toX)
  }
})

test('a Captain behind a rampart cannot receive the redirected pierce', () => {
  for (const screened of [false, true]) {
    const guards = [post(unit.worker, -9, 16), post(unit.worker, 13, 22)]
    if (screened) guards.push(post(unit.infantryElite, 10, 14))
    const horde = createHorde({ ...rampartLane, guards }, 1)
    spawn(horde, unit.archerElite, -120, -32)
    const landed = until(horde, 30, frame => frame.hits > 0)
    assert.deepEqual(landed.damage.map(hit => hit.amount), screened ? [14] : [14, 10])
    assert.equal(landed.effects.some(effect => effect.kind === 'cover'), false)
  }
})

test('Spinecaster spread skips a Captain screened by a rampart', async t => {
  for (const visibleCaptain of [false, true]) {
    await t.test(visibleCaptain ? 'hits the next visible Captain' : 'hits the intended victim', () => {
      const guards = [post(unit.worker, -5, 5), post(unit.worker, 9, 20), post(unit.infantryElite, 1, 13)]
      if (visibleCaptain) guards.push(post(unit.infantryElite, 1, 27))
      const horde = createHorde({ ...rampartLane, playerRace: 'demons', guards }, 1)
      spawn(horde, unit.archerVeteran, -41, 20)
      const landed = until(horde, 30, frame => frame.hits > 0)
      assert.deepEqual(landed.damage.map(hit => hit.amount), visibleCaptain ? [7, 1] : [7, 4])
      const victim = guards[visibleCaptain ? 3 : 1]
      assert.equal(landed.damage[1].x, victim.x)
      assert.equal(landed.damage[1].y, victim.y)
      assert.equal(landed.effects.some(effect => effect.kind === 'cover'), visibleCaptain)
    })
  }
})

test('a Pavise Captain takes the primary bolt and its ally takes the pierce', () => {
  const horde = createHorde({ ...flat, guards: [{ x: 0, y: 0, creature: settlementUnit('humans', unit.archerElite) }] }, 1)
  spawn(horde, unit.engineer, 98)
  const release = until(horde, 18, frame => frame.arrows.length > 0)
  spawn(horde, unit.infantryElite, release.data[0] - 15)
  const covered = until(horde, 12, frame => frame.damage.some(hit => hit.kind === 'incoming'))
  assert.deepEqual(covered.damage.map(hit => hit.amount), [24, 10])
  const shield = covered.effects.find(effect => effect.kind === 'cover')
  assert.ok(shield)
  assert.equal(covered.damage[0].x, shield.x)
  assert.ok(covered.damage[1].x > shield.x)
  assert.equal(covered.impacts.arrowArmor, 2)
})

test('a lethal primary bolt still pierces past a fallen Pavise Captain', () => {
  const captain = post(unit.infantryElite)
  captain.creature.body = { ...captain.creature.body, maxHp: 12 }
  const horde = createHorde({ ...flat, guards: [captain, post(unit.engineer, 15)] }, 1)
  spawn(horde, unit.archerElite, -90)
  const hit = until(horde, 30, frame => frame.hits > 0)
  assert.deepEqual(hit.damage.map(damage => damage.amount), [12, 10])
  assert.equal(hit.guards[0].hp, 0)
  assert.equal(hit.impacts.arrowArmor, 2)
})

test('grounded fliers can be marked and have their melee windups interrupted', () => {
  const mark = createHorde({ ...flat, playerRace: 'demons', guards: [post(unit.flier)] }, 1)
  spawn(mark, unit.infantryElite, -17)
  const exposed = until(mark, 12, frame => frame.hits > 0)
  assert.ok(!exposed.guards[0].airborne)
  assert.ok(exposed.effects.some(effect => effect.kind === 'expose'))

  const wing = settlementUnit('demons', unit.flier)
  const creature = { ...wing, powers: [{ ...wing.powers[0], impactTick: 15 }] }
  const melee = createHorde({ ...flat, race: 'demons', playerRace: 'demons', guards: [{ x: 0, y: 0, creature }] }, 1)
  spawn(melee, unit.infantryVeteran, -16)
  const windup = until(melee, 2, frame => frame.guards[0].attackTick >= 0)
  assert.ok(!windup.guards[0].airborne)
  const staggered = until(melee, 12, frame => frame.hits > 0)
  assert.equal(staggered.guards[0].attackTick, -1)
  assert.ok(staggered.effects.some(effect => effect.kind === 'disrupt'))
})

test('the Bridge Bell interrupts a windup through armor that blocks all HP damage', () => {
  const warden = settlementUnit('humans', unit.infantryVeteran)
  const creature = { ...warden, powers: [{ ...warden.powers[0], impactTick: 32, ticks: 40 }] }
  const horde = createHorde({ ...flat, guards: [{ x: 0, y: 0, creature }] }, 1)
  spawn(horde, unit.legendary, -27)
  until(horde, 2, frame => frame.guards[0].attackTick >= 0)
  const ram = until(horde, 30, frame => frame.deflections.length > 0)
  assert.equal(ram.guards[0].hp, warden.body.maxHp)
  assert.equal(ram.guards[0].attackTick, -1)
  assert.ok(ram.effects.some(effect => effect.kind === 'disrupt'))
})

test('the Spitter slows troops at the landing point even after the original target is erased', () => {
  const horde = createHorde({
    ...flat, race: 'demons', guards: [{ x: 0, y: 0, creature: settlementUnit('demons', unit.archerElite) }],
  }, 1)
  spawn(horde, unit.engineer, 98)
  const release = until(horde, 12, frame => frame.arrows.length > 0)
  const shot = release.arrows[0]
  horde.erase({ x: release.data[0], y: 0 })
  while (horde.snapshot().tick < shot.impact - 1) horde.advance()
  spawn(horde, unit.engineer, shot.toX + 10)
  horde.advance()
  const burst = horde.snapshot()
  assert.ok(burst.effects.some(effect => effect.kind === 'disrupt'))
  assert.equal(burst.damage.length, 0)
  assert.equal(burst.casualties, 0)
  assert.ok(shot.toX + 10 - burst.data[0] < settlementUnit('humans', unit.engineer).body.speed * .6)
})

test('Spitter bursts use the wall sightline from the landing point', () => {
  const spitter = settlementUnit('demons', unit.archerElite)
  const creature = { ...spitter, behavior: { ...spitter.behavior, aggro: 0, leash: 0 } }
  const level = {
    ...flat, race: 'demons', buildings: [{ x: -225, y: 0, maxHp: 1000 }],
    guards: [{ x: 50, y: -30, creature }],
    fort: { keep: 0, maxHp: 100, walls: [{ x: 0, y: 0, vertical: false }], gate: { x: 36, y: 0 } },
  }
  for (const [x, y, factor] of [[6, 10, .55], [14.5, -8.5, 1]]) {
    const horde = createHorde(level, 1)
    spawn(horde, unit.archer, 16, 10)
    const release = until(horde, 12, frame => frame.arrows.length > 0)
    const shot = release.arrows[0]
    horde.erase({ x: 16, y: 10 })
    until(horde, shot.flightTicks, frame => frame.tick === shot.impact - 1)
    spawn(horde, unit.worker, x, y)
    horde.advance()
    const { data, effects, damage } = horde.snapshot()
    assert.ok(effects.some(effect => effect.kind === 'disrupt'))
    assert.equal(damage.length, 0)
    const distance = Math.hypot(data[0] - x, data[1] - y)
    assert.ok(Math.abs(distance - unitFor('humans', unit.worker).body.speed * factor) < .001)
  }
})

test('garrison aim leads a road runner through the end of an Ashbow slow', () => {
  const ashbow = settlementUnit('demons', unit.archer)
  const creature = {
    ...ashbow, powers: [{ ...ashbow.powers[0], trigger: 180 }],
    behavior: { ...ashbow.behavior, aggro: 0, leash: 0 },
  }
  const building = { x: -100, y: 0, kind: 'hut', maxHp: 1000, garrison: { range: 300, reloadTicks: 27, shots: 1 } }
  const terrain = {
    cells: Array(flat.width * flat.height / tile ** 2).fill(ground.grass),
    trail: Array.from({ length: 31 }, (_, i) => ({ x: (i - 15) * tile, y: 0 })),
  }
  const horde = createHorde({
    ...flat, terrain, race: 'demons', buildings: [building], guards: [{ x: -45, y: 0, creature }],
  }, 1)
  spawn(horde, unit.fast, 150)
  const first = until(horde, 2, frame => frame.bolts.length > 0)
  const speed = unitFor('humans', unit.fast).body.speed * 1.4
  assert.ok(Math.abs(first.bolts[0].toX - (150 - speed * bolt.flightTicks)) < .001)

  const slowed = until(horde, 20, frame => frame.effects.some(effect => effect.kind === 'disrupt'))
  const launch = first.tick + building.garrison.reloadTicks
  const before = until(horde, 20, frame => frame.tick === launch - 1)
  horde.advance()
  const shot = horde.snapshot().bolts[0]
  const slowTicks = slowed.tick + 18 - launch
  assert.ok(slowTicks > 0 && slowTicks < bolt.flightTicks)
  const lead = speed * (bolt.flightTicks - slowTicks + .55 * slowTicks)
  assert.ok(Math.abs(shot.toX - (before.data[0] - lead)) < .001)
  const runner = until(horde, bolt.flightTicks, frame => frame.tick === shot.impact - 1)
  assert.ok(Math.abs(runner.data[0] - shot.toX) < .001)
  horde.advance()
  assert.ok(horde.snapshot().damage.some(hit => hit.tick === shot.impact && hit.amount === bolt.damage))
})

test('garrison bolts lead a hasted Archangel at flight pace and hit only their forecast layer', () => {
  const building = { x: -120, y: 0, kind: 'hut', maxHp: 1000, garrison: { range: 300, reloadTicks: 10, shots: 1 } }
  const terrain = {
    cells: Array(flat.width * flat.height / tile ** 2).fill(ground.grass),
    trail: Array.from({ length: 31 }, (_, i) => ({ x: (i - 15) * tile, y: 0 })),
  }
  const horde = createHorde({ ...flat, buildings: [building], terrain, spells: new Set(['haste']) }, 1)
  const angel = unitFor('humans', unit.greatswordElite)
  spawn(horde, unit.greatswordElite, 130)
  horde.cast('haste')
  const launch = until(horde, 2, frame => frame.bolts.length > 0)
  const [groundBolt] = launch.bolts
  assert.equal(groundBolt.elevation, undefined)
  const volley = launch.tick + building.garrison.reloadTicks
  const before = until(horde, volley, frame => frame.tick === volley - 1)
  horde.advance()
  const [, air] = horde.snapshot().bolts
  assert.equal(air.elevation, angel.movement.altitude)
  const lead = angel.body.speed * 1.5 * bolt.flightTicks
  assert.ok(Math.abs(air.toX - (before.data[0] - lead)) < .001)

  const beforeGround = until(horde, bolt.flightTicks, frame => frame.tick === groundBolt.impact - 1)
  assert.deepEqual(beforeGround.airborne, [0])
  assert.ok(Math.abs(beforeGround.data[0] - groundBolt.toX) < .001)
  horde.advance()
  assert.equal(horde.snapshot().damage.length, 0)
  const hit = until(horde, bolt.flightTicks, frame => frame.tick === air.impact)
  assert.deepEqual(hit.damage.map(({ amount, elevation }) => [amount, elevation]), [[bolt.damage, air.elevation]])
})

test('the Bridge Bell suppresses a Manor reprisal while released arrows stay in flight', () => {
  const building = { x: 0, y: 0, kind: 'manor', material: 'wood', maxHp: 1800, garrison: { range: 120, reloadTicks: 20, shots: 1 } }
  const level = { ...flat, buildings: [building] }
  const horde = createHorde(level, 1)
  spawn(horde, unit.legendary, siteSpec(level, 0).radius + 30)
  const firstVolley = until(horde, 2, frame => frame.bolts.length > 0)
  assert.equal(firstVolley.bolts.length, 1)
  const ram = until(horde, 30, frame => frame.hits > 0)
  assert.ok(ram.effects.some(effect => effect.kind === 'disrupt'))
  assert.equal(ram.hp[0], 1648)
  assert.ok(ram.bolts.length > 0)
  const [reprisal] = ram.siteEffects
  assert.equal(reprisal.kind, 'volley')
  const due = until(horde, reprisal.until - ram.tick, frame => frame.tick === reprisal.until)
  assert.equal(due.bolts.length, 0)
  assert.deepEqual(due.siteEffects, [])
  const resumed = until(horde, 50, frame => frame.bolts.length > 0)
  assert.equal(resumed.tick, ram.tick + 48)
})

test('windup advantages depend on the approach and the weapon reach', () => {
  const level = { ...flat, buildings: [{ x: 0, y: 0, kind: 'hut', material: 'wood', maxHp: 1800 }] }
  const building = siteSpec(level, 0).radius
  for (const [id, radius, gap, start] of [
    [unit.archer, 4.5, 65, 0], [unit.archer, 4.5, 75, 5],
    [unit.archerVeteran, 5, 66, 5], [unit.archerVeteran, 5, 83, 0],
    [unit.fast, 9, 3, 0], [unit.fast, 9, 9, 5],
  ]) {
    const horde = createHorde(level, 1)
    spawn(horde, id, building + radius + gap)
    const windup = until(horde, 8, frame => frame.data[4] >= 0)
    assert.equal(windup.data[4], start)
    assert.equal(windup.effects.some(effect => effect.kind === 'rush'), start > 0)
  }
})

test('a stationary Archer starts a full windup after its first target dies', () => {
  const first = post(unit.engineer)
  first.creature.body = { ...first.creature.body, maxHp: 1 }
  const horde = createHorde({ ...flat, guards: [first, post(unit.engineer, 0, 40)] }, 1)
  spawn(horde, unit.archer, -70)
  until(horde, 2, frame => frame.data[4] >= 0)
  spawn(horde, unit.worker, -11.5)
  const death = until(horde, 12, frame => !frame.guards[0].hp)
  horde.advance()
  const retargeted = horde.snapshot()
  assert.equal(retargeted.data[0], death.data[0])
  assert.equal(retargeted.data[1], death.data[1])
  assert.equal(retargeted.data[4], 0)
})
