import assert from 'node:assert/strict'
import test from 'node:test'
import { biomeId } from '../src/content/biomes.ts'
import { materialFor, materialId } from '../src/content/materials.ts'
import { ground } from '../src/content/ground.ts'
import { settlementUnit } from '../src/content/creatures.ts'
import { unit, unitCatalogs, unitFor } from '../src/content/units.ts'
import { battleBearings, createKingdom } from '../src/generation/campaign.ts'
import { bodyClass, resolveDamage } from '../src/content/matchups.ts'
import { battlefield, generateLevel } from '../src/generation/level.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { navigation } from '../src/simulation/navigation.ts'
import { createSiege } from '../src/simulation/siege.ts'
import { distanceToSegmentSquared, obstruction, roadDistances, pathWidth, trailWidth } from '../src/terrain.ts'
import { radius, recruitDoor, siteMaterial, siteSpec, towerSpec } from '../src/world.ts'

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

test('the first five campaign layouts have a mandatory-target counter for both starting factions', () => {
  for (const layout of [1, 2]) {
    for (const seed of [1, 2, 17, 100, 301]) {
      const world = createKingdom(seed, layout)
      assert.deepEqual(world.trail.map(site => site.difficulty), [1, 2, 3, 4, 5])
      for (const site of world.trail) {
        const level = battlefield(world, site)
        if (site.difficulty >= 4) assert.ok(level.towers.some(tower => towerSpec(level.race, tower).bombard))
        for (const race of ['humans', 'demons']) {
          const starter = unitFor(race, unit.worker).powers[0]
          for (let i = 0; i < level.buildings.length + level.towers.length; i++) {
            const material = siteMaterial(level, i)
            assert.equal(material, materialId.wood)
            assert.ok(resolveDamage(starter, materialFor(material), {}) > 0)
          }
          for (const { creature } of level.guards) {
            assert.ok(resolveDamage(starter, bodyClass(creature.body), {}) > 0)
          }
        }
      }
    }
  }
})

test('campaign entries connect to the gate and local paths reach clear recruit doors', () => {
  const world = createKingdom(42, 1)
  const outer = [world.trail[2], world.trail[4], world.at(-19, 15), world.at(25, 34)].map(site => {
    const level = battlefield(world, site)
    assert.deepEqual(level, battlefield(world, site))
    return { level, bearings: battleBearings(world, site) }
  })
  const lateBearings = [{ x: 1, y: 1 }, { x: .001, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 }, { x: .01, y: 1 }, { x: 1, y: -1 }]
  const late = generateLevel(16, 99999, { race: 'demons', biome: biomeId.inferno, bearings: lateBearings })
  assert.ok(late.towers.some(tower => towerSpec(late.race, tower).art === 'stables'))
  for (const { level, bearings } of [...outer, { level: late, bearings: lateBearings }]) {
    const { buildings, towers, guards, terrain, width, height, fort } = level
    const sites = [...buildings, ...towers]
    const nav = navigation(level, (x, y, size) => !obstruction(level, x, y, size), () => true)
    const siege = fort && createSiege(fort, buildings[fort.keep], resolveBattleInput(level, unitCatalogs.humans, [unit.infantry]), nav, () => {})
    const roads = [...terrain.trail, ...terrain.paths]
    for (const { x, y } of roads) {
      if (Math.abs(x) + radius > width / 2 || Math.abs(y) + radius > height / 2) continue
      assert.equal(obstruction(level, x, y, radius), undefined)
      assert.ok(!siege?.blocked(x, y, radius))
      assert.ok(sites.every((p, i) => distance({ x, y }, p) >= siteSpec(level, i).radius + radius))
    }
    // A continuous painted route has neighboring centerline samples within one path half-width.
    const connected = new Set([0])
    const queue = [0]
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const current = roads[queue[cursor]]
      for (let i = 0; i < roads.length; i++) {
        if (connected.has(i) || distance(roads[i], current) > pathWidth) continue
        connected.add(i)
        queue.push(i)
      }
    }
    const reaches = p => queue.some(i => distance(p, roads[i]) < 4)
    if (fort) assert.ok(reaches(fort.gate))
    for (const { x, y } of bearings) {
      const t = 1 / Math.max(Math.abs(2 * x / width), Math.abs(2 * y / height))
      assert.ok(reaches({ x: x * t, y: y * t }))
    }
    for (const home of guards.filter(g => g.reserveFor !== undefined)) {
      const size = home.creature.body.radius
      const door = recruitDoor(level.race, towers[home.reserveFor], size)
      assert.ok(queue.some(i => i >= terrain.trail.length && distance(roads[i], door) < pathWidth))
      assert.equal(nav.pace(door.x, door.y), 1.4)
      assert.ok(nav.clear(door.x, door.y, home, size))
      assert.ok(!siege || siege.clearPath(door.x, door.y, home, size))
      assert.ok(sites.every((p, i) => distanceToSegmentSquared(p, door, home) >= (siteSpec(level, i).radius + size) ** 2))
    }
  }
})

test('mill and cauldron plots stay beside production and leave walkable ground', () => {
  for (const [race, biome] of [['humans', biomeId.grassland], ['demons', biomeId.inferno]]) {
    const level = generateLevel(42, 105, { race, biome })
    const { terrain } = level
    const mills = level.towers.filter(tower => towerSpec(race, tower).plot)
    assert.ok(mills.length > 0)
    assert.equal(terrain.plots.length, mills.length)
    const route = roadDistances(terrain.trail, level.width, level.height, trailWidth)
    const path = roadDistances(terrain.paths, level.width, level.height, pathWidth)
    const battle = createHorde(level, 1)
    for (const plot of terrain.plots) {
      assert.ok(mills.some(mill => distance(mill, plot) < 100))
      assert.ok(route(plot.x, plot.y) > trailWidth)
      assert.ok(path(plot.x, plot.y) > pathWidth)
      battle.spawn(plot)
    }
    assert.equal(battle.snapshot().count, terrain.plots.length)
  }
})

test('each faction patrol leaves the road in pursuit and resumes its route outside the full moat', () => {
  for (const [race, biome] of [['humans', biomeId.grassland], ['demons', biomeId.inferno]]) {
    const level = generateLevel(42, 10, { race, biome })
    assert.equal(level.fort.moat, 'full')
    assert.equal(level.guards[0].patrol, undefined)
    const index = level.guards.findIndex(g => g.patrol)
    assert.ok(index > 0)
    const [near, far] = level.guards[index].patrol
    const battle = createHorde(level, 1)
    let frame = battle.snapshot()
    function step() {
      battle.advance()
      frame = battle.snapshot(frame.data.buffer)
    }
    function visit(point) {
      for (let i = 0; i < 200 && distance(frame.guards[index], point) > .01; i++) step()
      assert.ok(distance(frame.guards[index], point) <= .01)
    }

    visit(near)
    visit(far)
    const dx = far.x - near.x, dy = far.y - near.y, length = distance(near, far)
    const { body, powers: [attack] } = level.guards[index].creature
    const workerRadius = unitFor(race, unit.worker).body.radius
    const lureDistance = Math.max(35, body.radius + workerRadius + attack.trigger + 7)
    battle.select(unit.worker)
    battle.spawn({ x: far.x - dy / length * lureDistance, y: far.y + dx / length * lureDistance })
    assert.equal(battle.snapshot(frame.data.buffer).count, 1)
    const offRoute = () => {
      const guard = frame.guards[index]
      return Math.abs((guard.x - near.x) * dy - (guard.y - near.y) * dx) / length
    }
    for (let i = 0; i < 60 && offRoute() < 3; i++) step()
    assert.ok(offRoute() >= 3)
    battle.erase({ x: frame.data[0], y: frame.data[1] })
    assert.equal(battle.snapshot(frame.data.buffer).count, 0)
    visit(near)
    visit(far)
  }
})

test('a pursuing patrol can return around a building from a tile with a blocked center', () => {
  const race = 'demons'
  const generated = generateLevel(0, 1)
  const terrain = { cells: generated.terrain.cells.map(() => ground.grass), trail: [] }
  const building = { x: 0, y: 0, kind: 'hut', maxHp: 4000 }
  const near = { x: -54, y: -14 }, far = { x: 4, y: -64 }
  const creature = settlementUnit(race, unit.greatsword)
  const guards = [{ x: -4, y: -58, creature, patrol: [near, far] }]
  const level = { ...generated, race, terrain, buildings: [building], guards }
  const battle = createHorde(level, 1)
  let frame = battle.snapshot()
  function step() {
    battle.advance()
    frame = battle.snapshot(frame.data.buffer)
  }
  function waitUntil(condition) {
    for (let i = 0; i < 250 && !condition(); i++) step()
    assert.ok(condition())
  }

  waitUntil(() => distance(frame.guards[0], near) < .1)
  waitUntil(() => distance(frame.guards[0], far) < .1)
  for (let i = 0; i < 20; i++) step()
  battle.select(unit.archer)
  battle.spawn({ x: 63, y: -12 })
  waitUntil(() => frame.guards[0].x > 40)
  const clearance = siteSpec(level, 0).radius + creature.body.radius
  assert.ok(distanceToSegmentSquared(building, frame.guards[0], near) < clearance ** 2)
  assert.ok(frame.count > 0)
  battle.erase({ x: frame.data[0], y: frame.data[1] })
  waitUntil(() => distance(frame.guards[0], near) < .1)
})
