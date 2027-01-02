import assert from 'node:assert/strict'
import test from 'node:test'
import { recordBattleArena } from '../src/battle-checkpoint.ts'
import { citySections, insideCity, sideStart } from '../src/city-wall.ts'
import { outworks } from '../src/fort.ts'
import { squareKind } from '../src/generation/settlement-squares.ts'
import { unit } from '../src/content/units.ts'
import { ground } from '../src/content/ground.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { cityBridges } from '../src/generation/city-river.ts'
import { fortifiedGiantCapacity, giantCapacity } from '../src/generation/settlement-size.ts'
import { atlasPlan, materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { applyTown, worldDistrict } from '../src/generation/world-settlements.ts'
import { restoreBattleArena } from '../src/restore-battle-checkpoint.ts'
import { cellAt, distanceToSegmentSquared, obstruction } from '../src/terrain.ts'
import { siteSpec } from '../src/world.ts'

test('faction capitals share their wards, landscape and defenders across atlas, battle and checkpoint', () => {
  const seed = 0, layout = 10
  const plan = planWorld(seed, layout)
  const world = materializeWorld(plan)
  const atlas = materializeWorld(atlasPlan(plan))
  const campaign = campaignSites(plan)
  const capitals = plan.sites.filter(s => s.giant)
  assert.deepEqual(new Set(capitals.map(s => s.race)), new Set(['humans', 'demons']))
  assert.equal(capitals.length, 3)
  assert.deepEqual(new Set(capitals.map(s => s.landmark.kind)), new Set(['peak', 'river', 'lava']))
  for (const site of capitals) {
    const level = worldDistrict(world, site)
    const buildings = [...level.buildings, ...level.towers]
    assert.ok(buildings.length >= 500 && buildings.length <= giantCapacity)
    const parcel = campaign.guardianParcel(site)
    assert.ok(buildings.every(p => parcel.contains(site.x + p.x, site.y + p.y)))
    const guardians = level.guards.filter(g => g.creature.art === 'legendary')
    assert.equal(guardians.length, 2)
    assert.notDeepEqual(guardians[0].patrol, guardians[1].patrol)
    const marker = site.landmark
    const terrain = { lava: ground.lava, peak: ground.mountain, river: ground.water }
    assert.equal(level.terrain.cells[cellAt(level, marker.x - site.x, marker.y - site.y)], terrain[marker.kind])
    const trade = { lava: 'smithy', peak: 'chapel', river: 'market' }
    assert.ok(buildings.some((p, i) => siteSpec(level, i).art === trade[marker.kind]
      && Math.hypot(site.x + p.x - marker.x, site.y + p.y - marker.y) < site.wards[0].radius))
    for (const { a, b } of cityBridges(site)) {
      for (let i = 0; i <= 16; i++) {
        const x = a.x + (b.x - a.x) * i / 16, y = a.y + (b.y - a.y) * i / 16
        assert.ok(atlas.bridgeAt(x, y) > 0)
        assert.equal(obstruction(level, x - site.x, y - site.y, 15), undefined)
      }
    }
    const progress = { seed, layout, battle: site }
    const arena = recordBattleArena(progress, level)
    assert.deepEqual(recordBattleArena(progress, restoreBattleArena(arena)), arena)
    assert.throws(() => restoreBattleArena({ ...arena, layout: 9 }), /invalid width/)
  }
})

test('fortified capitals keep separate courts, manned drill yards, corner batteries and attached forts through reload', () => {
  const seed = 417, layout = 11
  const world = materializeWorld(planWorld(seed, layout))
  for (const site of world.sites.filter(s => s.giant)) {
    const progress = { seed, layout, battle: site }
    const arena = recordBattleArena(progress, worldDistrict(world, site))
    const level = restoreBattleArena(arena)
    assert.deepEqual(recordBattleArena(progress, level), arena)
    assert.throws(() => restoreBattleArena({ ...arena, layout: 10 }))
    const { cityWall, guards, terrain } = level
    const sites = [...level.buildings, ...level.towers]
    assert.ok(sites.length >= 650 && sites.length <= fortifiedGiantCapacity)
    const squares = kind => terrain.streets.filter(s => squareKind(s) === kind)
    const courts = squares('sanctum')
    const guardians = guards.filter(g => g.creature.art === 'legendary')
    assert.equal(courts.length, 2)
    assert.equal(guardians.length, 2)
    assert.ok(Math.hypot(guardians[0].x - guardians[1].x, guardians[0].y - guardians[1].y) > 900)
    for (const { a, b } of courts) assert.ok(guardians.some(g => distanceToSegmentSquared(g, a, b) < 1))
    const drills = squares('parade')
    assert.ok(drills.length >= 3)
    const barracks = sites.filter((_, i) => siteSpec(level, i).art === 'barracks')
    assert.ok(drills.some(s => barracks.filter(p => distanceToSegmentSquared(p, s.a, s.b) < (s.radius + 45) ** 2).length >= 2))
    const avenue = terrain.streets.filter(s => s.surface === 'paving' && s.radius === 20)
    assert.ok(avenue.reduce((sum, { a, b }) => sum + Math.hypot(a.x - b.x, a.y - b.y), 0) > 4000)
    const blocks = terrain.streets.filter(s => s.kind === 'lane' && insideCity(cityWall, s.a.x, s.a.y, 0)
      && Math.hypot(s.a.x - s.b.x, s.a.y - s.b.y) > 240 && sites.filter(p => distanceToSegmentSquared(p, s.a, s.b) < 72 ** 2).length >= 7)
    assert.ok(blocks.length >= 3)
    const ranks = drills.map(s => guards.filter(g => !g.patrol && distanceToSegmentSquared(g, s.a, s.b) < s.radius ** 2))
    assert.ok(ranks.every(row => row.length > 1))
    assert.ok(new Set(ranks.flat().map(g => g.creature.id)).size >= 3)

    const towers = sites.filter((_, i) => ['watchtower', 'bombard'].includes(siteSpec(level, i).art))
    const ring = citySections(cityWall).slice(0, sideStart(cityWall, 4))
    const corners = ring.filter((p, i) => {
      const prev = ring.at(i - 1)
      return prev.side !== p.side || prev.straight !== p.straight
    })
    const interior = towers.filter(p => insideCity(cityWall, p.x, p.y, 0))
    const covered = corners.filter(p => interior.some(q => Math.hypot(p.x - q.x, p.y - q.y) < 150))
    assert.ok(covered.length >= corners.length * .85)
    const yards = outworks(cityWall)
    assert.ok(yards.length >= 3)
    for (const yard of yards) {
      assert.ok(towers.some(p => insideCity(yard, p.x, p.y, 0)))
      assert.ok(guards.some(p => insideCity(yard, p.x, p.y, 0)))
    }
  }
})

test('giant cities drill and train the full ordinary roster, even after rebuilding for the other faction', () => {
  const seed = 417, layout = 12
  const world = materializeWorld(planWorld(seed, layout))
  const roster = new Set(Object.values(unit).filter(id => id !== unit.legendary))
  const capitals = world.sites.filter(site => site.giant)
  assert.deepEqual(new Set(capitals.map(site => site.race)), new Set(['humans', 'demons']))
  for (const site of capitals) {
    const progress = { seed, layout, battle: site }
    const arena = recordBattleArena(progress, worldDistrict(world, site))
    const original = restoreBattleArena(arena)
    assert.deepEqual(recordBattleArena(progress, original), arena)
    const homes = [...original.buildings, ...original.towers]
    const lanes = original.terrain.streets.filter(s => s.kind === 'lane' && Math.hypot(s.b.x, s.b.y) > 1500)
    assert.ok(lanes.length)
    for (const { a, b } of lanes) assert.ok(homes.some(p => distanceToSegmentSquared(p, a, b) < 110 ** 2))

    applyTown(world, site, { id: site.id, level: 129, race: site.race === 'humans' ? 'demons' : 'humans' })
    for (const { guards, terrain } of [original, worldDistrict(world, site)]) {
      assert.equal(guards.filter(g => g.creature.id === unit.legendary).length, 2)
      assert.deepEqual(new Set(guards.filter(g => g.reserveFor !== undefined).map(g => g.creature.id)), roster)
      const yards = terrain.streets.filter(s => squareKind(s) === 'parade')
      assert.equal(yards.length, roster.size)
      const companies = yards.map(({ a, b, radius }) => {
        const troops = guards.filter(g => !g.patrol && g.reserveFor === undefined && distanceToSegmentSquared(g, a, b) < radius ** 2)
        assert.ok(troops.length >= 4 && troops.every(g => g.creature.id === troops[0].creature.id))
        assert.ok(guards.some(g => g.patrol?.length === 2 && g.patrol.every(p => distanceToSegmentSquared(p, a, b) < 1)))
        return troops[0].creature.id
      })
      assert.deepEqual(new Set(companies), roster)
    }
  }
})
