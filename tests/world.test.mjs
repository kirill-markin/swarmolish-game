import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canopyWidth, landscapeHeight, paintLandmarks } from '../src/rendering/landscape.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { Canvas } from '@napi-rs/canvas'
import { paintWorldAtlas, worldBattleGround } from '../src/rendering/world-ground.ts'
import { atlasTileLevel, worldTileApron } from '../src/rendering/atlas-tiles.ts'
import { groundCenter } from '../src/rendering/landscape-layout.ts'
import { atlasPlan, materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { ground } from '../src/content/ground.ts'
import { segmentDepth } from '../src/generation/world-grid.ts'
import { groveSpacing, worldTrees } from '../src/generation/world-trees.ts'
import { worldDistrict } from '../src/generation/world-settlements.ts'
import { cellAt, obstruction, routes, tile } from '../src/terrain.ts'
import { projection, siteSpec } from '../src/world.ts'

import { recordBattleArena } from '../src/battle-checkpoint.ts'
import { restoreBattleArena } from '../src/restore-battle-checkpoint.ts'
const plan = planWorld(417)
const world = materializeWorld(plan)

test('the opening farm stays temperate on the drainage divide', () => {
  const { relief } = world
  const { x, y } = plan.capital
  const z = relief.elevation(x, y)
  assert.ok(relief.temperature(x, y, z) > .23)
  assert.ok(relief.moisture(x, y, z) > .30)
  assert.equal(relief.inferno(x, y), 0)
})

test('the frontier leads across a river between two playable biomes with visible ridges', () => {
  assert.ok(plan.roads.some(({ a, b, pieces }) => a.biome !== b.biome && pieces.some(p => p.bridge)))
})

test('world plans have repeatable but seed-dependent terrain, routes and settlement positions', () => {
  const shape = ({ sites, roads }) => [sites.map(({ x, y, environment }) => [x, y, environment]), roads.map(({ a, b }) => [a.id, b.id])]
  assert.deepEqual(shape(plan), shape(planWorld(417)))
  assert.notDeepEqual(shape(plan), shape(planWorld(72)))
  assert.ok(world.sites.length > 100)
  assert.ok(world.roads.length > 100)
  assert.equal(new Set(world.sites.map(site => site.name)).size, world.sites.length)
  const environments = new Set(world.sites.map(site => site.environment))
  for (const required of ['Alpine', 'Dry basin', 'Coastal plain', 'Floodplain', 'Woodlands']) assert.ok(environments.has(required))
})

test('a coastal lake stays continuous where its bed crosses sea level', () => {
  const y = -3930
  const depth = x => world.water.wetness(x, y, world.relief.elevation(x, y))
  const inland = depth(-16424), offshore = depth(-16423)
  assert.ok(inland > 0 && offshore > 0)
  assert.ok(Math.abs(inland - offshore) < 2)
})

test('roads avoid sea and lakes and use marked bridges when crossing rivers', () => {
  let bridges = 0
  for (const road of world.roads) {
    assert.equal(road.points[0], road.a)
    assert.equal(road.points.at(-1), road.b)
    for (const { a, b, bridge } of road.pieces) {
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2
      const height = world.relief.elevation(x, y)
      assert.ok(world.water.stillWater(x, y, height) <= 0)
      if (!bridge) assert.ok(world.water.wetness(x, y, height) <= 0)
      assert.equal(world.rockAt(x, y, 0), false)
      if (world.water.riverAt(x, y) <= 0) continue
      assert.equal(bridge, true)
      assert.ok(world.bridgeAt(x, y) > 0)
      bridges++
    }
  }
  assert.ok(bridges > 30)
})

test('the default world generates reachable, dry battle targets across all settlement types', () => {
  for (const site of world.sites) {
    const level = worldDistrict(world, site)
    assert.deepEqual(level.terrain.world.origin, { x: site.x, y: site.y })
    const restored = restoreBattleArena(recordBattleArena({ seed: plan.seed, layout: 3, battle: site }, level))
    assert.deepEqual(restored.terrain.cells, level.terrain.cells)
    const [main] = level.buildings
    const access = routes(level.width / tile, level.terrain.cells, cellAt(level, main.x, main.y))
    for (const [i, building] of [...level.buildings, ...level.towers].entries()) {
      assert.equal(obstruction(level, building.x, building.y, siteSpec(level, i).radius), undefined, site.name)
      assert.ok(access[cellAt(level, building.x, building.y)] >= 0, site.name)
    }
  }
})

test('the compact atlas plan preserves paths, bridges and mountain passes', () => {
  const packed = atlasPlan(plan)
  assert.ok(packed.roads.every(road => !('pieces' in road)))
  const unpacked = materializeWorld(structuredClone(packed))
  assert.equal(unpacked.roads.length, plan.roads.length)
  for (const [i, road] of unpacked.roads.entries()) assert.deepEqual(road.pieces, plan.roads[i].pieces)
  assert.ok(plan.ridges.some(peak => peak.rise > 500 && plan.ridges.some(other =>
    peak !== other && Math.hypot(peak.x - other.x, peak.y - other.y) < peak.radius + other.radius)))
})

test('a junction next to lava can reach dry building lots on the battle grid', () => {
  const volcanic = materializeWorld(planWorld(0))
  const bank = volcanic.sites.find(s => s.race === 'demons')
  assert.ok(worldDistrict(volcanic, bank).buildings.length)
})

test('groves retain their roots across zooms and block dense interiors while leaving gaps on the fringe', () => {
  const dense = new Set()
  let gaps = 0
  for (const id of [190264, 210560]) {
    const site = world.sites.find(s => s.id === id)
    const level = worldDistrict(world, site)
    const { lots, paths } = level.terrain.world
    const sample = spacing => worldTrees(world, site.x - level.width / 2, site.y - level.height / 2,
      site.x + level.width / 2, site.y + level.height / 2, lots, (x, y) => segmentDepth(x, y, paths), spacing, level.version)
    const trees = sample(groveSpacing)
    const coarse = sample(4 * groveSpacing)
    assert.ok(coarse.length > 0 && coarse.length < trees.length)
    for (const root of coarse) assert.deepEqual(trees.find(t => t.x === root.x && t.y === root.y), root)
    for (const { base, inferno, growth } of trees) {
      const x = base.x - site.x, y = base.y - site.y
      const kind = inferno ? ground.needle : ground.tree
      if (growth < 3) {
        if (!obstruction(level, x + tile, y, 4)) gaps++
        continue
      }
      if (x < -level.width / 2 || y < -level.height / 2 ||
        x + groveSpacing >= level.width / 2 || y + groveSpacing >= level.height / 2) continue
      for (let dy = 0; dy < groveSpacing; dy += tile) {
        for (let dx = 0; dx < groveSpacing; dx += tile) {
          assert.equal(obstruction(level, x + dx, y + dy, 4), kind)
        }
      }
      dense.add(kind)
    }
  }
  assert.deepEqual(dense, new Set([ground.tree, ground.needle]))
  assert.ok(gaps > 0)
})

function atlasPainter() {
  const groves = pixels(canopyWidth, landscapeHeight)
  paintLandmarks(groves, 0)
  return paintWorldAtlas(atlasPlan(plan), groves.ctx.getImageData(0, 0, canopyWidth, landscapeHeight))
}

test('the first district tiles carry the same moated forts and outposts as the close view', () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const paint = atlasPainter()
    for (const race of ['humans', 'demons']) {
      const site = plan.sites.find(s => s.race === race && s.difficulty === 10)
      const level = worldDistrict(world, site)
      assert.ok(level.fort.moat && level.terrain.world.paths.length)
      const keep = level.buildings[level.fort.keep]
      const at = zoom => {
        const step = 2 ** atlasTileLevel(zoom)
        const x = site.x + keep.x, y = Math.round((site.y + keep.y) * projection)
        return paint(x - 64 * step, y - 64 * step, 128, step).settlements.find(s => s.id === site.id)
      }
      assert.equal(at(.18), undefined)
      const district = at(.26)
      assert.deepEqual(district.fort, level.fort)
      assert.deepEqual(district.buildings, level.buildings)
      assert.deepEqual(district.towers, level.towers)
      assert.deepEqual(at(1), district)
    }
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})

test('projected mountain columns match battle ground and survive regional tile seams', () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const site = plan.sites.find(s => plan.ridges.some(r =>
      s.difficulty > 10 && r.rise > 230 && Math.abs(r.x - s.x) < 460 && r.y < s.y && r.y > s.y - 790))
    const level = worldDistrict(world, site)
    const battle = worldBattleGround(level)
    const { cx, cy } = groundCenter(level)
    const tile = atlasPainter()
    const ctx = battle.canvas.getContext('2d')
    const column = battle.columns.find(c => c.bottom - c.top > 100 && Math.abs(c.x) < cx - 40)
    assert.ok(column)
    const px = site.x + column.x, py = Math.round(site.y * projection) + column.top + 36
    const detail = tile(px - 32, py - 32, 64, 1).canvas.getContext('2d')
    const sample = (c, x, y) => Array.from(c.getImageData(x, y, 1, 1).data)
    assert.deepEqual(sample(detail, 32 + worldTileApron, 32 + worldTileApron),
      sample(ctx, cx + column.x, cy + column.top + 36))
    const west = tile(px - 512, py - 256, 64, 8).canvas.getContext('2d')
    const east = tile(px, py - 256, 64, 8).canvas.getContext('2d')
    for (let i = 6; i < 58; i++) {
      assert.deepEqual(sample(west, 64 + worldTileApron, i + worldTileApron).slice(0, 3),
        sample(east, worldTileApron, i + worldTileApron).slice(0, 3))
    }
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})
