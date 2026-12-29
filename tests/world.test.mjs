import assert from 'node:assert/strict'
import test from 'node:test'
import { canopyWidth, landscapeHeight, paintLandmarks } from '../src/rendering/landscape.ts'
import { roadColor } from '../src/rendering/road-surface.ts'
import { grain } from '../src/rendering/contour.ts'
import { microGround, nativePatch } from '../src/rendering/micro-ground.ts'
import { waterColor } from '../src/rendering/relief.ts'
import { paintWorldBridges } from '../src/rendering/world-bridges.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { Canvas, Path2D } from '@napi-rs/canvas'
import { paintWorldAtlas, worldBattleGround } from '../src/rendering/world-ground.ts'
import { microCoverage, nearestDetail, scaleFades } from '../src/rendering/atlas-visibility.ts'
import { approachDepth, terrainDepth } from '../src/rendering/atlas-depth.ts'
import { atlasTileLevel, atlasTileSize, battleDensity, coversScreen, inspectionDensity, overviewStep, tileKey, worldTileApron } from '../src/rendering/atlas-tiles.ts'
import { groundCenter } from '../src/rendering/landscape-layout.ts'
import { atlasPlan, materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { ground } from '../src/content/ground.ts'
import { materialFor } from '../src/content/materials.ts'
import { bodyClass, resolveDamage } from '../src/content/matchups.ts'
import { unit, unitFor } from '../src/content/units.ts'
import { fortGeometry, initialFortOverlap, moatGeometry, crossesWater } from '../src/fort.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { segmentDepth, worldHeight, worldWidth } from '../src/generation/world-grid.ts'
import { groveSpacing, worldTrees } from '../src/generation/world-trees.ts'
import { generateLevel } from '../src/generation/level.ts'
import { approachGround, openCountryGround, worldDistrict } from '../src/generation/world-settlements.ts'
import { atDrawingScale, atlasWindow, battleView, battleWindow, bindAtlas, constrainView, districtView, inBattleReach, inspectionAt, maxAtlasZoom, openingLimits, zoomAt, zoomOutProgress } from '../src/input/atlas.ts'
import { inspectionFocus } from '../src/rendering/inspection-focus.ts'
import { createStrays } from '../src/rendering/strays.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { obstruction, tile } from '../src/terrain.ts'
import { projection, recruitDoor, siteFootprint, siteMaterial, siteSpec, stride } from '../src/world.ts'
import { recordBattleArena } from '../src/battle-checkpoint.ts'
import { restoreBattleArena } from '../src/restore-battle-checkpoint.ts'

const plan = planWorld(417)
const world = materializeWorld(plan)

test('drawing scale fits neighboring towns and keeps battles active just beyond the viewport', () => {
  const zoom = .224
  assert.ok(atDrawingScale(zoom))
  assert.ok(!atDrawingScale(.223))
  const bounds = atlasWindow({ x: 0, y: 0, zoom }, { left: -1000, right: 1000, top: -577, bottom: 577 })
  for (const [width, height] of [[2000, 1154], [1154, 2000], [3840, 2160]]) {
    const screen = districtView(plan.capital, { x: 127, y: -51, zoom }, width, height)
    const frame = battleWindow(screen)
    const left = frame.cx - screen.cx, top = frame.cy - screen.cy
    assert.ok(left >= 0 && top >= 0 && left + screen.w <= frame.w && top + screen.h <= frame.h)
    const density = battleDensity(frame)
    assert.ok(density > 0 && frame.w * density <= 4096 && frame.h * density <= 3072)
    assert.ok(Number.isInteger(frame.w * density) && Number.isInteger(frame.h * density))
  }
  assert.ok(inBattleReach({ x: 1152, y: 0 }, bounds))
  assert.ok(inBattleReach({ x: bounds.left - 1200, y: 0 }, bounds))
  assert.ok(!inBattleReach({ x: 0, y: bounds.bottom / projection + 2000 }, bounds))
})

test('distant Imps cross the farm boundary and damage the hut without walking through trees', () => {
  const arena = worldDistrict(world, plan.capital)
  const field = approachGround(world, plan.capital, arena)
  const hut = { ...generateLevel(plan.seed, 1).buildings[0], garrison: undefined }
  const battle = createHorde({ ...arena, guards: [], playerRace: 'demons', buildings: [hut], roaming: true }, 1)
  battle.expand(field)
  battle.spawn({ x: 0, y: -1185 })
  const size = unitFor('demons', unit.worker).body.radius
  let frame = battle.snapshot()
  assert.equal(frame.count, 1)
  for (let tick = 0; tick < 800 && frame.hp[0] === hut.maxHp; tick++) {
    battle.advance()
    frame = battle.snapshot(frame.data.buffer)
    assert.equal(obstruction(field, frame.data[0], frame.data[1], size), undefined)
  }
  assert.ok(frame.hp[0] < hut.maxHp)
  assert.ok(Math.hypot(frame.data[0], frame.data[1]) < 60)
})

test('the world seed reproduces the road network and every settlement stays reachable from the capital', () => {
  const packed = atlasPlan(plan)
  assert.deepEqual(atlasPlan(planWorld(plan.seed)), packed)
  assert.notDeepEqual(planWorld(72).sites, plan.sites)
  const atlas = materializeWorld(structuredClone(packed))
  assert.deepEqual(atlas.roads, world.roads)
  assert.deepEqual(worldDistrict(atlas, plan.sites[4]), worldDistrict(world, plan.sites[4]))

  const owned = new Map()
  const { frontier } = campaignSites(plan, { layout: 3, owned: [], battle: null })
  assert.deepEqual([...frontier(owned)], [plan.capital])
  while (owned.size < plan.sites.length) {
    const next = frontier(owned)
    assert.ok(next.size, 'The campaign frontier closed before every settlement opened')
    for (const site of next) owned.set(site.id, site)
  }

  let crossings = 0
  for (const road of atlas.roads) {
    for (const { a, b, bridge } of road.pieces) {
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2
      const height = world.relief.elevation(x, y)
      assert.ok(world.water.stillWater(x, y, height) <= 0)
      assert.equal(world.rockAt(x, y, 0), false)
      if (world.water.riverAt(x, y) <= 0) continue
      assert.ok(bridge && atlas.bridgeAt(x, y) > 0)
      crossings++
    }
  }
  assert.ok(crossings > 0)
})

test('cobbles follow the road heading and keep their spacing when a route is split', () => {
  const noise = grain(plan.seed)
  const paving = { surface: 'paving', radius: 15, offset: 0, bridge: false }
  const east = { ...paving, a: { x: -27, y: 0 }, b: { x: 27, y: 0 } }
  const south = { ...paving, a: { x: 0, y: -27 }, b: { x: 0, y: 27 } }
  const joint = { x: -4, y: 0 }
  const sample = roads => {
    const colors = []
    for (let py = -5; py <= 5; py++) {
      for (let x = -7; x <= 7; x++) colors.push(roadColor(x, py / projection, py, 1, roads, -Infinity, 0, 0, noise))
    }
    return colors
  }
  assert.notDeepEqual(sample([east]), sample([south]))
  assert.deepEqual(sample([east]), sample([{ ...east, b: joint }, { ...east, a: joint, offset: 23 }]))
})

test('road widths vary in ground space and the outer cobbles break the nominal edge', () => {
  const piece = { a: { x: 0, y: 120 }, b: { x: 320, y: 120 }, radius: 15, offset: 0, bridge: false }
  const painted = (surface, x, across, broad) => {
    const y = piece.a.y + across
    return typeof roadColor(x, y, y * projection, 1, [{ ...piece, surface }], -Infinity, 0, broad, () => 0) === 'number'
  }
  for (const [surface, radius] of [['trail', 7.5], ['dirt', 11.4], ['gravel', 13.8]]) {
    assert.ok(painted(surface, 80, radius + 1, 1))
    assert.ok(!painted(surface, 80, radius - 1, -1))
  }
  for (const side of [-1, 1]) {
    const samples = Array.from({ length: 160 }, (_, x) => x)
    assert.ok(samples.some(x => painted('paving', x, side * 16, 0)))
    assert.ok(samples.some(x => !painted('paving', x, side * 14, 0)))
    assert.ok(samples.every(x => painted('paving', x, side * 10, 0)))
  }
})

test('the opening trail and wooded clearing match the planned world and leave raid entrances open', () => {
  const level = worldDistrict(world, plan.capital)
  const { trail, world: district } = level.terrain
  const approach = world.roads.find(road => road.a.id === plan.capital.id)
  assert.deepEqual(district.roads, approach.pieces.slice(0, district.roads.length))
  assert.deepEqual(new Set(world.roads.map(road => road.pieces[0].surface)), new Set(['trail', 'dirt', 'gravel', 'paving']))
  assert.ok(trail.some(p => p.y > 30) && trail.some(p => p.y < -10))
  for (const { x, y } of trail) assert.ok(world.roadAt(x, y) > 10)
  const trees = worldTrees(world, -384, -264, 384, 264, [], () => -Infinity, groveSpacing, level.version)
  assert.ok(trees.length > 100)
  for (const { x, y } of trees) {
    assert.equal(obstruction(level, x, y, 4), ground.tree)
    assert.ok(world.roadAt(x, y) < -12)
  }
  for (let x = -375; x <= 180; x += tile) assert.equal(obstruction(level, x, 0, 4), undefined)
  for (let y = -255; y < 0; y += tile) assert.equal(obstruction(level, 0, y, 4), undefined)
})

test('generated districts leave dry objectives, clear gates and recruit exits, and early damage counters', () => {
  const starters = ['humans', 'demons'].map(race => unitFor(race, unit.worker))
  const footprint = Math.max(...starters.map(({ body }) => body.radius))
  for (const candidate of [world, materializeWorld(planWorld(0)), materializeWorld(planWorld(0xffffffff))]) {
    const sites = candidate === world ? world.sites : candidate.sites.filter(site => site.difficulty <= 5)
    assert.deepEqual([...new Set(sites.filter(site => site.difficulty <= 5).map(site => site.difficulty))], [1, 2, 3, 4, 5])
    for (const site of sites) {
      const level = worldDistrict(candidate, site)
      const { fort, buildings, towers, guards } = level
      const label = `seed ${candidate.seed}, ${site.name}`
      assert.deepEqual(level.terrain.world.origin, { x: site.x, y: site.y })
      for (const [i, building] of [...buildings, ...towers].entries()) {
        assert.equal(obstruction(level, building.x, building.y, siteSpec(level, i).radius), undefined, label)
        if (site.difficulty <= 5) {
          const material = materialFor(siteMaterial(level, i))
          for (const { powers } of starters) assert.ok(resolveDamage(powers[0], material, {}) > 0, label)
        }
      }

      const moat = fort && moatGeometry(fort, buildings[fort.keep])
      if (fort) {
        const keep = buildings[fort.keep]
        const { extent, outerBank } = fortGeometry(fort)
        for (let y = keep.y + extent / 2; y <= keep.y + (moat ? outerBank : extent) + footprint; y += 1) {
          const point = { x: fort.gate.x, y }
          assert.equal(obstruction(level, point.x, point.y, footprint), undefined, label)
          assert.ok(!initialFortOverlap(fort, moat, point, footprint), label)
        }
      }

      for (const { creature, reserveFor } of guards) {
        if (reserveFor !== undefined) {
          const size = creature.body.radius
          const door = recruitDoor(level.race, towers[reserveFor], size)
          assert.equal(obstruction(level, door.x, door.y, size), undefined, label)
          assert.ok(!fort || !initialFortOverlap(fort, moat, door, size), label)
        }
        if (site.difficulty <= 5) {
          for (const { powers } of starters) assert.ok(resolveDamage(powers[0], bodyClass(creature.body), {}) > 0, label)
        }
      }
    }
  }
})

test('a neighboring battle and open country respect a captured moat and its bridge', () => {
  const town = world.sites.find(s => s.id === 161824)
  const neighbor = world.sites.find(s => s.id === 166412)
  const { fort, buildings } = worldDistrict(world, town)
  assert.equal(fort.moat, 'full')
  const keep = buildings[fort.keep]
  const moat = moatGeometry(fort, keep)
  const level = worldDistrict(world, neighbor)
  const battle = createHorde({ ...level, playerRace: 'demons', roaming: true }, 1)
  battle.expand(approachGround(world, neighbor, level))
  battle.select(unit.infantry)
  const size = unitFor('demons', unit.infantry).body.radius
  const dx = town.x - neighbor.x, dy = town.y - neighbor.y
  const open = openCountryGround(world, undefined)
  const water = { x: keep.x + 144, y: keep.y }
  assert.equal(open(town.x + water.x, town.y + water.y, size), false)
  assert.ok(open(town.x + fort.gate.x, town.y + keep.y + 81, size))
  battle.spawn({ x: dx + water.x, y: dy + water.y })
  assert.equal(battle.count, 0)
  assert.ok(battle.spawn({ x: dx + keep.x, y: dy + keep.y }))
  let x = keep.x, y = keep.y, frame = battle.snapshot()
  for (let tick = 0; tick < 160; tick++) {
    battle.advance()
    frame = battle.snapshot(frame.data.buffer)
    const nx = frame.data[0] - dx, ny = frame.data[1] - dy
    assert.equal(crossesWater(moat, x, y, nx, ny, size), false)
    x = nx
    y = ny
  }
  assert.ok(x > keep.x + 160, 'The soldier must leave the courtyard via the bridge')
})

test('a moated campaign keep is within attack reach from the bridge approach, and a recruit walks from exit to post', () => {
  const site = world.sites.find(({ id }) => id === 205348)
  assert.ok(site, 'South Wolfrock is missing from seed 417')
  const level = worldDistrict(world, site)
  const { fort, buildings, towers, guards } = level
  assert.equal(fort?.moat, 'full')
  const keep = buildings[fort.keep]
  const { bridge } = moatGeometry(fort, keep)
  const battle = createHorde({ ...level, playerRace: 'humans', roster: [unit.engineer] }, 1)
  let frame = battle.snapshot()
  function step() {
    battle.advance()
    frame = battle.snapshot(frame.data.buffer)
  }

  const recruit = guards.findIndex(({ reserveFor }) => reserveFor !== undefined)
  assert.ok(recruit >= 0, 'The district must have a recruit')
  const home = guards[recruit]
  const exit = recruitDoor(level.race, towers[home.reserveFor], home.creature.body.radius)
  const training = frame.training[recruit]
  assert.ok(training > 0)
  for (let tick = 0; tick < training; tick++) step()
  assert.equal(frame.guards[recruit].spawnedAt, frame.tick)
  assert.deepEqual({ x: frame.guards[recruit].x, y: frame.guards[recruit].y }, exit)
  for (let tick = 0; tick < 60; tick++) step()
  assert.ok(Math.hypot(frame.guards[recruit].x - home.x, frame.guards[recruit].y - home.y) <= 16)

  const spawn = { x: fort.gate.x, y: bridge.bottom + 24 }
  const { body, powers: [attack] } = unitFor('humans', unit.engineer)
  const reach = siteFootprint(keep, siteSpec(level, fort.keep)).radius + body.radius + attack.trigger
  battle.select(unit.engineer)
  battle.spawn(spawn)
  frame = battle.snapshot(frame.data.buffer)
  assert.equal(frame.count, 1)
  const inReach = () => frame.data.some((x, i) =>
    i % stride === 0 && Math.hypot(x - keep.x, frame.data[i + 1] - keep.y) <= reach)
  for (let tick = 0; tick < 240 && !inReach(); tick++) {
    if (tick % 3 === 0) battle.spawn(spawn)
    step()
  }
  assert.ok(inReach(), 'An engineer must reach the keep from outside the moat')
  assert.ok(frame.wallHp.every(hp => hp > 0), 'The route must work before a breach')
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

test('a zoom layer waits for the last visible tile, including across the world origin', () => {
  const size = 256
  const screen = { left: -100, top: -256, right: 256, bottom: 1 }
  const cache = new Map()
  for (const [left, top] of [[-256, -256], [0, -256], [-256, 0]]) cache.set(tileKey({ left, top, size }), true)
  cache.set(tileKey({ left: 0, top: 0, size: size * 2 }), true)
  assert.equal(coversScreen(screen, size, cache), false)
  cache.set(tileKey({ left: 0, top: 0, size }), true)
  assert.equal(coversScreen(screen, size, cache), true)
})

test('micro terrain waits for native coverage and keeps the outgoing layer through zoom reversals', async () => {
  const size = 16, screen = { left: -1, right: 1, top: 0, bottom: 1 }
  const cache = new Map()
  function add(left, size) {
    const tile = { left, top: 0, size }
    cache.set(tileKey(tile), { tile, points: new Float64Array([left + .25, .25]) })
  }
  add(-size, size)
  add(0, size)
  add(-256, 256)
  const coverage = () => microCoverage(screen, size, cache, 1024)
  assert.equal(coverage().depth, 1024)
  assert.ok(!coverage().ready)
  add(0, 256)
  assert.equal(coverage().depth, 256)
  assert.ok(coverage().ready)
  cache.delete(tileKey({ left: 0, top: 0, size }))
  assert.ok(!coverage().ready)
  assert.equal(nearestDetail(cache.values(), size, 0, 0, 32, screen), undefined)

  let releases = 0
  const fades = scaleFades(() => releases++)
  const outgoing = Promise.withResolvers()
  const first = fades.track(size, [outgoing.promise])
  assert.ok(fades.retains(size))
  assert.ok(!fades.canFocus(size * 2))
  const reversal = Promise.withResolvers()
  const second = fades.track(size, [reversal.promise])
  outgoing.reject(new DOMException('Reversed', 'AbortError'))
  await first
  assert.ok(fades.retains(size))
  assert.equal(releases, 0)
  reversal.resolve()
  await second
  assert.ok(!fades.retains(size))
  assert.ok(fades.canFocus(size))
  assert.equal(releases, 1)
})

test('inspection tiles add detail without moving the world grid or occluders', () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const { tile } = atlasPainter()
    const size = 64
    const site = plan.sites.find(s => s.id === 166412)
    const x = site.x + 203, y = Math.round(site.y * projection) + Math.round(-22 * projection)
    const left = x - size / 2, top = y - size / 2
    const base = tile(left, top, size, 1)
    assert.ok(base.depth)
    for (const zoom of [3.5, 10]) {
      const step = 2 ** atlasTileLevel(zoom)
      const scale = 1 / step
      assert.equal(scale, zoom === 10 ? 4 : 2)
      const fine = tile(left, top, size * scale, step)
      assert.deepEqual(fine.depth, base.depth)
      assert.deepEqual(fine.settlements, base.settlements)
      const width = size * scale
      const crop = (data, offset) => data.canvas.getContext('2d').getImageData(
        worldTileApron + offset, worldTileApron, width / 2, width).data
      const right = crop(fine, width / 2)
      const shifted = tile(x, top, width, step)
      assert.deepEqual(crop(shifted, 0), right)
      assert.ok(right.some((value, i) => i % 4 === 0 && (i / 4) % scale && value !== right[i - 4]))
    }
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})

test('shallow water keeps its ripple targets under a bridge shadow and stops at the deck', () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const { ctx } = pixels(64, 64)
    const surface = pixels(64, 64).ctx
    const depth = new Float32Array(64 * 64).fill(-Infinity)
    const bridge = [[-200, -64, 128, 256].map(x => ({ x, y: 12 / projection }))]
    const image = ctx => ctx.getImageData(0, 0, 64, 64)
    const targets = patch => microGround(patch, plan.seed, 0, 0, 256, 1 / 32).points
    function fill(color) {
      ctx.fillStyle = '#' + color.toString(16)
      ctx.fillRect(0, 0, 64, 64)
      surface.putImageData(image(ctx), 0, 0)
      return nativePatch(image(ctx), depth, -28, -28)
    }
    const deep = targets(fill(waterColor(0, 0, 50, 1, () => 0)))
    assert.ok(deep.length)
    for (const [d, north, noise] of [[3, 1, .8], [1, 1, 0], [1, -1, 0], [50, 1, 0]]) {
      const bare = fill(waterColor(0, 0, d, north, () => noise))
      assert.deepEqual(targets(bare), deep)
      paintWorldBridges(() => ctx, bridge, 0, 0, 64, 64, 1, surface)
      const shaded = nativePatch(image(ctx), depth, -28, -28, image(surface).data)
      const shadow = 32 * 64 + 32
      assert.notEqual(shaded.data[shadow * 4], bare.data[shadow * 4])
      assert.notEqual(shaded.materials[2 * 64 + 32], bare.materials[shadow])
      assert.deepEqual(targets(shaded), deep)
    }
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})

test('microscopic terrain joins across native and fractional boundaries and keeps its magnetic targets', () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const { tile } = atlasPainter()
    const n = atlasTileSize
    const pad = worldTileApron
    for (const zoom of [12, 31.7, 256, 1024, 2048]) {
      const step = 2 ** atlasTileLevel(zoom)
      const size = n * step
      assert.equal(inspectionDensity(zoom), 4)
      assert.ok(step * zoom >= 1.5 && step * zoom < 3)
      const paint = (left, top) => {
        const { canvas, points, depth, settlements } = tile(left, top, n, step)
        assert.equal(canvas.width, n + 2 * pad)
        assert.equal(canvas.height, canvas.width)
        assert.equal(depth, undefined)
        assert.deepEqual(settlements, [])
        const ctx = canvas.getContext('2d')
        const crop = (x, y) => ctx.getImageData(pad + x, pad + y, n / 2, n / 2).data
        return { tile: { left, top, size }, points, crop }
      }
      const center = paint(64 - size / 2, -size / 2)
      const tiles = []
      for (const i of [0, 1]) {
        for (const j of [0, 1]) {
          const neighbor = paint(64 + (i - 1) * size, (j - 1) * size)
          const rendered = neighbor.crop((1 - i) * n / 2, (1 - j) * n / 2)
          assert.deepEqual(rendered, center.crop(i * n / 2, j * n / 2))
          assert.ok(rendered.every((value, k) => k % 4 !== 3 || value === 255))
          tiles.push(neighbor)
        }
      }
      const point = nearestDetail([center], size, 64, 0, size / 2)
      if (point) {
        const adjacent = nearestDetail(tiles, size, point.x, point.y, 1e-8)
        assert.ok(adjacent)
      }
      assert.equal(nearestDetail(tiles, size, 70 + size, size, .01), undefined)
    }
    const focus = (x, y, zoom) => {
      const step = 2 ** atlasTileLevel(zoom)
      const size = n * step
      const left = Math.floor(x / size) * size, top = Math.floor(y / size) * size
      const { points } = tile(left, top, n, step)
      return nearestDetail([{ tile: { left, top, size }, points }], size, x, y, 1)
    }
    const blade = focus(71.9, -.68, 32)
    assert.ok(blade)
    const close = focus(blade.x, blade.y, 2048)
    assert.ok(Math.hypot(close.x - blade.x, close.y - blade.y) < 1e-8)
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})

test('the permanent overview covers the projected world and aligns with distant tiles', () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const { overview, tile } = atlasPainter()
    const base = overview()
    assert.ok(base.width * overviewStep >= worldWidth && base.height * overviewStep >= worldHeight * projection)
    const { canvas } = tile(-32 * overviewStep, -32 * overviewStep, 64, overviewStep)
    const crop = (image, x, y) => image.getContext('2d').getImageData(x, y, 64, 64).data
    const region = crop(canvas, worldTileApron, worldTileApron)
    const overviewPixels = crop(base, base.width / 2 - 32, base.height / 2 - 32)
    // Subpixel line coverage can round by one channel value at a different canvas origin.
    assert.ok(region.every((value, i) => i % 4 === 3 ? value === 255 : Math.abs(value - overviewPixels[i]) <= 1))
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})

test('wheel zoom and a moving pinch keep the same settlement under the gesture', () => {
  const { x, y } = plan.sites[4]
  const settlement = { x, y: Math.round(y * projection) }
  const cursor = { x: -72, y: 48 }
  const moved = { x: 96, y: 24 }
  let view = { x: settlement.x - cursor.x / .125, y: settlement.y - cursor.y / .125, zoom: .125 }
  for (const [from, to, factor, zoom] of [[cursor, cursor, 4, .5], [cursor, moved, 2, 1], [moved, moved, .125, .125]]) {
    view = zoomAt(view, from, to, factor)
    assert.equal(view.zoom, zoom)
    assert.deepEqual({ x: view.x + to.x / zoom, y: view.y + to.y / zoom }, settlement)
  }
})

test('extreme zoom keeps a subpixel target under a moving pinch and tolerates small reversals', () => {
  const view = { x: worldWidth / 2 - 100, y: -worldHeight / 4, zoom: 16 }
  const cursor = { x: 373.5, y: -142.75 }
  const pinch = { x: 87.5, y: -12.25 }
  const near = zoomAt(view, cursor, pinch, 1e4)
  assert.equal(near.zoom, 2048)
  assert.equal(near.zoom, maxAtlasZoom)
  for (const axis of ['x', 'y']) {
    assert.equal(view[axis] + cursor[axis] / view.zoom, near[axis] + pinch[axis] / near.zoom)
  }
  assert.deepEqual(zoomAt(near, pinch, cursor, view.zoom / near.zoom), view)
  let active = false
  assert.deepEqual([16, 31, 32, 30, near.zoom, 27, 26, 31, 32].map(zoom => active = inspectionAt(zoom, active)),
    [false, false, true, true, true, true, false, false, true])
})

test('a staggered pinch release keeps off-center focus until the remaining finger drags', t => {
  let frame
  const surface = Object.assign(new EventTarget(), {
    parentElement: { hidden: false }, closest: () => null, classList: { add() {}, remove() {} },
    setPointerCapture() {}, hasPointerCapture: () => true,
  })
  const globals = {
    window: new EventTarget(), innerWidth: 1000, innerHeight: 600,
    document: { querySelector: selector => selector === 'dialog[open]' ? null : selector === '#game' ? surface : {} },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: callback => { frame = callback; return 1 },
  }
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key])
    globalThis[key] = value
  }
  const limits = { min: 1, max: maxAtlasZoom, bounds: { left: -100, top: -100, right: 100, bottom: 100 } }
  const body = { feet: { x: 7.5, y: 0 }, elapsed: 0 }
  let focus, stops = 0
  const camera = bindAtlas(surface, view => {
    const active = inspectionAt(view.zoom, false)
    if (active && !focus) focus = inspectionFocus(camera.inspectionCamera, assert.fail, point => {
      assert.deepEqual(point, body.feet)
      return body
    })
    camera.setInspection(active)
  }, assert.fail, () => stops++, () => limits, assert.fail)
  camera.setControls({ zoom: true, pan: false, confined: false })
  function touch(type, id, x) {
    const event = Object.assign(new Event(type), { pointerType: 'touch', button: 0, pointerId: id, clientX: x, clientY: 300 })
    if (type === 'pointerup') surface.onpointerup(event)
    else surface.dispatchEvent(event)
  }
  const input = camera.inspectionCamera
  for (const early of [false, true]) {
    focus = undefined
    camera.jump({ x: 0, y: 0, zoom: 16 })
    frame(1)
    stops = 0
    touch('pointerdown', 1, 570)
    touch('pointerdown', 2, 670)
    assert.equal(stops, 1)
    touch('pointermove', 1, 520)
    touch('pointermove', 2, 720)
    if (early) touch('pointerup', 2, 720)
    frame(17)
    assert.equal(focus.update(17, () => undefined), body)
    if (!early) touch('pointerup', 2, 720)
    const start = input.view
    assert.equal(start.zoom, 32)
    assert.equal(focus.update(33, () => undefined), body)
    touch('pointermove', 1, 524)
    assert.equal(input.panning, false)
    assert.equal(input.panRevision, 0)
    if (early) {
      touch('pointermove', 1, 552)
      frame(49)
      assert.deepEqual(input.view, { ...start, x: start.x - 1 })
      assert.equal(input.panRevision, 1)
    }
    touch('pointerup', 1, early ? 552 : 524)
    if (!early) assert.equal(focus.update(49, () => undefined), body)
    const click = Object.assign(new Event('click'), { detail: 1 })
    surface.dispatchEvent(click)
    assert.equal(click.cancelBubble, true)
  }
})

test('inspection freezes open-country steps, cancels pending strokes and preserves fading troops', async () => {
  const open = openCountryGround(world, undefined)
  const strays = createStrays(assert.fail, () => false, assert.fail, () => {})
  strays.equip('demons')
  strays.connect({ openGround: async ({ x, y }, radius) => open(x, y, radius) })
  const down = x => ({ type: 'down', x, y: 0 })
  strays.sample(down(700), unit.worker)
  strays.sample(down(800), unit.worker)
  await new Promise(setImmediate)
  assert.equal(strays.troops.length, 2)
  let time = 0
  const walker = strays.troops[0]
  while (walker.phase < 0 && time < 60000) strays.advance(time += 34, false)
  assert.ok(walker.phase >= 0)
  assert.equal(strays.sample(down(800), 'eraser'), 1)
  strays.sample(down(900), unit.worker)
  const snapshot = structuredClone(strays.troops)
  const resume = strays.freeze(time)
  await new Promise(setImmediate)
  strays.advance(time + 60000, false)
  assert.deepEqual(strays.troops, snapshot)
  resume(time + 60000)
  assert.equal(walker.born, snapshot[0].born + 60000)
  assert.equal(strays.troops[1].erased, snapshot[1].erased + 60000)
  strays.advance(time + 60000, false)
  assert.equal(walker.x, snapshot[0].x)
  strays.advance(time + 60034, false)
  assert.notEqual(walker.x, snapshot[0].x)
})

test('zoom lesson tracks the current scale in both directions up to the world overview', () => {
  const limits = { max: 8, min: 1 / 32 }
  const progress = zoom => zoomOutProgress(zoom, limits)
  assert.deepEqual([8, 2, .5, 2, .125, limits.min].map(progress), [0, .25, .5, .25, .75, 1])
  assert.ok(progress(limits.min * 1.001) < 1)
})

test('zooming and panning before capture keep the screen inside the opening view', () => {
  const site = plan.capital
  const level = worldDistrict(world, site)
  for (const [width, height] of [[390, 844], [1440, 900], [3440, 1040]]) {
    const limits = openingLimits(site, level, width, height, Math.max(3.5, width / 792))
    const { start, max } = limits
    const frame = { left: -width / 2, right: width / 2, top: -height / 2, bottom: height / 2 }
    const opening = atlasWindow(start, frame)
    const move = view => constrainView(view, limits, width, height)
    for (const x of [-1e4, 1e4]) for (const y of [-1e4, 1e4]) {
      const near = move({ x, y, zoom: max * 2 })
      assert.equal(near.zoom, max)
      assert.ok((near.x - start.x) * x > 0 && (near.y - start.y) * y > 0)
      assert.ok(Math.abs(near.x - site.x) <= level.width / 2)
      assert.ok(Math.abs(near.y - site.y * projection) <= level.height * projection / 2)
      const visible = atlasWindow(near, frame)
      assert.ok(visible.left >= opening.left - 1e-8 && visible.right <= opening.right + 1e-8)
      assert.ok(visible.top >= opening.top - 1e-8 && visible.bottom <= opening.bottom + 1e-8)
      assert.deepEqual(move({ ...near, zoom: .01 }), start)
    }
  }
})

test('brush coordinates follow the same world point through zoom and pan', () => {
  const site = plan.sites[4]
  const frame = { w: 360, h: 620, cx: 43, cy: 386 }
  const start = battleView(site, frame, 540)
  assert.equal((site.x - start.x) * start.zoom + 270, frame.cx * start.zoom)
  assert.equal((Math.round(site.y * projection) - start.y) * start.zoom + 465, frame.cy * start.zoom)
  const cursor = { x: 113, y: -84 }
  const away = zoomAt(start, cursor, cursor, .2)
  assert.ok(atDrawingScale(away.zoom))
  const icons = zoomAt(away, cursor, cursor, .5)
  assert.ok(!atDrawingScale(icons.zoom))
  const back = zoomAt(icons, cursor, cursor, 10)
  assert.ok(atDrawingScale(back.zoom))
  const restored = districtView(site, back, 540, 930)
  for (const key of Object.keys(frame)) assert.ok(Math.abs(frame[key] - restored[key]) < 1e-8)
  assert.equal(districtView(site, { ...start, x: start.x + 1152 }, 540, 930).cx, frame.cx - 1152)
})

test('the first district tiles carry the same moated forts and outposts as the close view', () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const { tile: paint } = atlasPainter()
    for (const race of ['humans', 'demons']) {
      const site = plan.sites.find(s => s.race === race && s.difficulty === 10)
      const level = worldDistrict(world, site)
      assert.ok(level.fort.moat)
      const arena = recordBattleArena({ seed: plan.seed, layout: 3, battle: site }, level)
      const restored = restoreBattleArena(arena)
      assert.deepEqual(restored.terrain.cells, level.terrain.cells)
      assert.deepEqual(restored.terrain.trail, level.terrain.trail)
      assert.deepEqual(restored.terrain.paths, level.terrain.paths)
      const keep = level.buildings[level.fort.keep]
      const at = zoom => {
        const step = 2 ** atlasTileLevel(zoom)
        const x = site.x + keep.x, y = Math.round((site.y + keep.y) * projection)
        return paint(x - 64 * step, y - 64 * step, 128, step).settlements.find(s => s.id === site.id)
      }
      assert.equal(at(.223), undefined)
      const district = at(.224)
      assert.deepEqual(district.fort, level.fort)
      assert.deepEqual(district.buildings, level.buildings)
      assert.deepEqual(district.towers, level.towers)
      assert.deepEqual(at(1), district)
    }
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})

test('a foreground crown hides part of a field and clips only sprites behind it', () => {
  const { OffscreenCanvas: previous, Path2D: path } = globalThis
  globalThis.OffscreenCanvas = Canvas
  globalThis.Path2D = Path2D
  try {
    const { tile } = atlasPainter()
    const site = plan.sites.find(s => s.id === 166412)
    const field = worldDistrict(world, site).terrain.plots.find(p => p.x === 203 && p.y === -22)
    const x = site.x + field.x, y = Math.round(site.y * projection) + Math.round(field.y * projection)
    const size = atlasTileSize
    const left = Math.floor(x / size) * size, top = Math.floor(y / size) * size
    const painted = tile(left, top, size, 1)
    const cache = new Map([[tileKey({ left, top, size }), painted]])
    const depth = terrainDepth(cache, size)
    const strips = approachDepth(cache, size, x - 1000, y, { cx: -984, cy: 6, w: 32, h: 12 }, { cx: 512, cy: 320 })
    assert.ok(strips.some(s => s.x >= 984 && s.x < 1016 && s.base > 0 && s.top < 6 && s.bottom > -6))
    const wide = size * 4
    const west = Math.floor(x / wide) * wide, north = Math.floor(y / wide) * wide
    const coarse = tile(west, north, size, 4)
    const area = new Map([[tileKey({ left: west, top: north, size: wide }), coarse]])
    const bands = approachDepth(area, wide, west, north, { cx: 0, cy: 0, w: wide, h: wide }, { cx: 0, cy: 0 })
    assert.ok(bands.length && bands.every(s => s.width === 4))

    const brush = pixels(32, 12)
    brush.ctx.translate(16 - x, 6 - y)
    brush.ctx.clip(depth(x - 16, y - 6, 32, 12, y), 'evenodd')
    brush.box(x - 16, y - 6, 32, 12, '#ffffff')
    const visible = brush.ctx.getImageData(0, 0, 32, 12).data
    const land = painted.canvas.getContext('2d').getImageData(x - left + worldTileApron - 16, y - top + worldTileApron - 6, 32, 12).data
    let leaves = 0, grain = 0
    for (let i = 0; i < land.length; i += 4) {
      if (!visible[i + 3]) {
        assert.ok(land[i + 1] > land[i], 'Field painted over the canopy')
        leaves++
      } else if (land[i] > land[i + 1]) grain++
    }
    assert.ok(leaves && grain)
    assert.equal(depth(x - 16, y - 6, 32, 12, y + 120), undefined)
  } finally {
    globalThis.OffscreenCanvas = previous
    globalThis.Path2D = path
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
    const { tile } = atlasPainter()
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
