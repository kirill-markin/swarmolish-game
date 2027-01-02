import assert from 'node:assert/strict'
import test from 'node:test'
import { recordBattleArena } from '../src/battle-checkpoint.ts'
import { restoreBattleArena } from '../src/restore-battle-checkpoint.ts'
import { landingOrder, meteorShower } from '../src/meteor-shower.ts'
import { ground } from '../src/content/ground.ts'
import { cellAt } from '../src/terrain.ts'
import { validScars } from '../src/generation/scars.ts'
import { citySections, sectionGeometry } from '../src/city-wall.ts'
import { worldPoint } from '../src/fort.ts'
import { surveyImpacts } from '../src/generation/impact-sites.ts'
import { materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { applyTown, settlementLayout, worldDistrict } from '../src/generation/world-settlements.ts'
import { siteFootprint, siteSpec } from '../src/world.ts'

test('a strike needs a foundation or wall, including rebuilt towns and off-center impacts', () => {
  const world = materializeWorld(planWorld(417, 9))
  const village = world.sites[1]
  const level = settlementLayout(world, village, undefined)
  const strike = (site, x, y) => ({ spell: 'armageddon', x: site.x + x, y: site.y + y, radius: 4, front: true })
  const mill = level.towers[0]
  const { radius } = siteFootprint(mill, siteSpec(level, level.buildings.length))
  const grazing = strike(village, mill.x + radius + 1, mill.y)
  const empty = strike(village, level.width / 2 - 12, 0)
  const survey = (...impacts) => surveyImpacts(world, undefined, impacts).map(impact => impact.destroyed)
  assert.deepEqual(survey(empty, grazing, grazing), [[], [village.id], []])

  applyTown(world, village, { id: village.id, level: 8, race: 'demons' })
  const rebuilt = settlementLayout(world, village, undefined)
  const home = rebuilt.towers[0]
  assert.deepEqual(survey(strike(village, home.x, home.y)), [[village.id]])

  const castle = world.sites.find(site => site.kind === 'Stronghold')
  const { cityWall } = settlementLayout(world, castle, undefined)
  const wall = citySections(cityWall).find(section => !section.straight)
  const along = sectionGeometry(wall).span / 3
  const edge = worldPoint(wall, wall.x + (wall.vertical ? 0 : along), wall.y + (wall.vertical ? along : 0), sectionGeometry(wall))
  const hit = strike(castle, edge.x, edge.y)
  const [scar] = surveyImpacts(world, undefined, [hit])
  assert.deepEqual(scar.destroyed, [castle.id])
  world.impacts.add(scar)
  assert.deepEqual(survey(hit), [[]])
})

test('overlapping showers raze each site once at its earliest landing across targets', () => {
  const world = materializeWorld(planWorld(417, 9))
  const site = world.sites[0]
  const radius = 450
  const offset = meteorShower({ x: 0, y: 0 }, radius).at(-1)
  const late = meteorShower({ x: site.x - offset.x, y: site.y - offset.y }, radius)
  const direct = meteorShower(site, radius)
  const hits = impacts => surveyImpacts(world, undefined, impacts)
    .flatMap((scar, i) => scar.destroyed.includes(site.id) ? [i] : [])
  assert.deepEqual(hits(late), [late.length - 1])
  assert.deepEqual(hits(landingOrder([late, direct, direct])), [1])
})

test('a flooded guard post keeps the surviving village checkpoint loadable with the same shoreline', () => {
  const plan = planWorld(417, 9)
  const world = materializeWorld(plan)
  const site = world.sites[1]
  const scars = surveyImpacts(world, undefined, [{ x: 383, y: 1983, radius: 2500, spell: 'moonfall', front: true }])
  assert.ok(validScars(scars))
  assert.ok(!scars[0].destroyed.includes(site.id))
  world.impacts.add(scars[0])
  const level = worldDistrict(world, site)
  const flooded = level.guards.some(g => level.terrain.cells[cellAt(level, g.x, g.y)] === ground.water)
  assert.ok(flooded)
  const arena = restoreBattleArena(recordBattleArena({ seed: 417, layout: 9, battle: site }, level))
  const restored = materializeWorld({ ...plan, scars: JSON.parse(JSON.stringify(scars)) })
  const resumed = worldDistrict(restored, site, true, { ...arena, id: site.id })
  assert.deepEqual(restored.impacts.lost, world.impacts.lost)
  assert.deepEqual(resumed.terrain.cells, level.terrain.cells)
  assert.deepEqual(resumed.terrain.trail, level.terrain.trail)
})
