import assert from 'node:assert/strict'
import test from 'node:test'
import { registerHooks } from 'node:module'
import { setImmediate } from 'node:timers/promises'
import { armyFor, impReward } from '../src/progression.ts'
import { basaltRow, canopyWidth, landscapeHeight, paintLandmarks, pineRow, treeFrame } from '../src/rendering/landscape.ts'
import { streetProps } from '../src/rendering/prop-layout.ts'
import { propRadius } from '../src/generation/neighborhood.ts'
import { districtRoads, roadColor } from '../src/rendering/road-surface.ts'
import { paintWorldBridges } from '../src/rendering/world-bridges.ts'
import { grain } from '../src/rendering/contour.ts'
import { terrainShadows } from '../src/rendering/grove-shadows.ts'
import { paintTrees, treeShadows } from '../src/rendering/world-understory.ts'
import { nearbyRidges, rockFaces } from '../src/rendering/rock-sprites.ts'
import { paintMountains } from '../src/rendering/world-ridges.ts'
import { brushes, pixels } from '../src/rendering/pixels.ts'
import { sheetImage } from './artwork.mjs'
import { Canvas, Path2D } from '@napi-rs/canvas'
import { paintWorldAtlas, worldBattleGround } from '../src/rendering/world-ground.ts'
import { paintWizardRange, paintWizardTarget } from '../src/rendering/wizard-range.ts'
import { paintPose } from '../src/rendering/ambient-pose.ts'
import { approachDepth, depthScale, packDepth, terrainContact, terrainDepth } from '../src/rendering/atlas-depth.ts'
import { actorDensity, atlasStep, atlasTileLevel, atlasTileSize, battleDensity, coversScreen, fineTerrainStep, overviewStep, tileKey, tileRange, tileStep, worldTileApron } from '../src/rendering/atlas-tiles.ts'
import { fadeDetails } from '../src/rendering/detail-fade.ts'
import { canopyTile, groundCenter, ridgeHeight, treeWidth, treeTile } from '../src/rendering/landscape-layout.ts'
import { atlasPlan, materializeWorld, planWorld, worldSurface } from '../src/generation/world-network.ts'
import { surveyImpacts } from '../src/generation/impact-sites.ts'
import { cliffRidge } from '../src/generation/world-scenery.ts'
import { defenseTier, districtBounds } from '../src/generation/settlement-size.ts'
import { woodenBuildings } from '../src/generation/settlement-material.ts'
import { settlementMoat } from '../src/city-moat.ts'
import { squareKind } from '../src/generation/settlement-squares.ts'
import { settlementEdge, settlementPlan } from '../src/generation/settlement-plan.ts'
import { clipSettlementRoads, regionalLines } from '../src/generation/settlement-roads.ts'
import { settlement } from '../src/generation/settlement-rank.ts'
import { ground } from '../src/content/ground.ts'
import { materialFor, materialId } from '../src/content/materials.ts'
import { resolveDamage } from '../src/content/matchups.ts'
import { settlementUnit } from '../src/content/creatures.ts'
import { armySlot, unit, unitCatalogs, unitFor } from '../src/content/units.ts'
import { protectedBrush } from '../src/simulation/enclosures.ts'
import { cityGeometry, outside, north, south, core, outwork, districtAt, cityClearance, citySections, crossesCityWall, insideCity } from '../src/city-wall.ts'
import { worldPoint, fortGeometry, initialFortOverlap, moatGeometry, crossesWater, fortPoint } from '../src/fort.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { freshCampaign } from '../src/campaign-save.ts'
import { roadSamples, segmentDepth, worldGrid } from '../src/generation/world-grid.ts'
import { groveSpacing, worldTrees } from '../src/generation/world-trees.ts'
import { hasSupportTarget } from '../src/generation/outskirts.ts'
import { farmTrees, firstBattle, worldVersion } from '../src/generation/opening-level.ts'
import { wizardLanding, wizardLessonRoute, wizardRoute } from '../src/generation/wizard-route.ts'
import { compactWizardStart, wizardStart, openingWizard, wizardRadius, wizardTargetRadius, inWizardRange } from '../src/wizard.ts'
import { generateLevel } from '../src/generation/level.ts'
import { applyTown, approachGround, atlasDistricts, atlasNetworks, cacheDistricts, districtOverview, districtMaterials, inspectWorldGround, openCountryGround, wizardGround, worldDistrict } from '../src/generation/world-settlements.ts'
import { townCapacity } from '../src/generation/town.ts'
import { savedCamera } from '../src/input/camera-save.ts'
import { inspectLevelGround } from '../src/input/inspect-ground.ts'
import { atDrawingScale, atlasWindow, battleView, battleWindow, constrainView, defeatView, districtView, homeView, inBattleReach, openingLimits, fitAtlas, spellRangeView, touchGesture, wizardLessonView, zoomAt, zoomOutProgress } from '../src/input/atlas.ts'
import { createWizardJourney } from '../src/input/wizard-journey.ts'
import { bindWheelGesture } from '../src/input/wheel.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { navigation } from '../src/simulation/navigation.ts'
import { defeatScene } from '../src/rendering/defeat.ts'
import { createStrays } from '../src/rendering/strays.ts'
import { fireballKnockback } from '../src/fireball.ts'
import { spellStats } from '../src/content/spells.ts'
import { idleRadius } from '../src/simulation/idle.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { cellAt, center, distanceToSegmentSquared, obstruction, tile, trailDistances, trailWidth } from '../src/terrain.ts'
import { healthBarTicks, isVictory, levelViewport, producerDoor, projection, recruitDoor, siteFootprint, siteMaterial, siteSpec, stride } from '../src/world.ts'
import { recordBattleArena } from '../src/battle-checkpoint.ts'
import { restoreBattleArena } from '../src/restore-battle-checkpoint.ts'

const plan = planWorld(417, 3)
const world = materializeWorld(plan)
const { worldHeight, worldWidth } = world.relief.grid

test('a square on the ground projects to a 2:1 diamond across detail levels and district views', () => {
  const origin = { x: 120, y: -240 }
  for (const zoom of [.224, 1, 2.1, 5]) {
    const camera = { ...origin, y: -120, zoom }
    for (const sign of [-1, 1]) {
      const corner = { x: origin.x + 24, y: origin.y + sign * 24 }
      const screen = districtView(corner, camera, 1200, 800)
      assert.ok(Math.abs(screen.cx - screen.w / 2 - 24) < 1e-10)
      assert.ok(Math.abs(screen.cy - screen.h / 2 - sign * 12) < 1e-10)
      const view = battleView(corner, screen, 1200)
      assert.ok(Math.hypot(view.x - camera.x, view.y - camera.y, view.zoom - zoom) < 1e-10)
    }
  }
})

test('tree roots and volcanic footholds stay rounded and touch their darkest shadows', () => {
  const ctx = new Canvas(canopyWidth, landscapeHeight).getContext('2d')
  paintLandmarks(brushes(ctx), 0)
  for (const row of [0, treeTile.height, pineRow, basaltRow, ridgeHeight]) {
    const mature = row === ridgeHeight
    const { width, height, top } = mature ? canopyTile : treeTile
    for (let x = 0; x < (mature ? canopyWidth : treeWidth); x += width) {
      const { data } = ctx.getImageData(x, row, width, height)
      const span = y => {
        let count = 0
        for (let i = 0; i < width; i++) if (data[4 * (y * width + i) + 3]) count++
        return count
      }
      assert.equal(span(0), 0)
      const bottom = span(top + 1) ? top + 1 : top
      assert.ok(span(bottom) > 0 && span(bottom) < Math.max(span(bottom - 1), span(bottom - 2)))
      const runs = treeShadows[row + ',' + x]
      const solid = (dx, dy) => {
        const col = width / 2 + dx
        return col >= 0 && col < width && data[4 * ((top + dy) * width + col) + 3]
      }
      let touchesCenter = false, west, east
      for (let k = 0; k < runs.length; k += 4) {
        if (runs[k + 3] !== 2) continue
        if (west === undefined || runs[k + 1] <= runs[west + 1]) west = k
        if (east === undefined || runs[k + 2] >= runs[east + 2]) east = k
        for (let dx = runs[k + 1]; dx < runs[k + 2]; dx++) {
          assert.ok([-1, 0, 1].some(i => solid(dx + i, runs[k] - 1) || solid(dx + i, runs[k])),
            'detached shadow at ' + [row, x, dx])
          if (dx === 0) touchesCenter = true
        }
      }
      assert.ok(touchesCenter)
      for (const [dx, dy, side] of [[runs[west + 1], runs[west], -1], [runs[east + 2] - 1, runs[east], 1]]) {
        assert.ok(!solid(dx, dy) && !solid(dx, dy - 1), 'dark rim must extend past the support at ' + [row, x, dx, dy])
        assert.ok(runs.some((y, k) => k % 4 === 0 && y === dy && runs[k + 1] <= dx + side && dx + side < runs[k + 2]
          && runs[k + 3] === 1), 'missing side shadow at ' + [row, x, dx, dy])
      }
    }
  }
})

test('atlas strips retain half-pixel roots and the sloped basalt rim', t => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  t.after(() => { globalThis.OffscreenCanvas = previous })
  const size = atlasTileSize, pad = worldTileApron
  const width = size + 2 * pad
  const image = new Canvas(width, width).getContext('2d').createImageData(width, width)
  const shade = terrainShadows(image)
  const trees = ['oak', 'basalt'].map(species => ({
    x: species === 'basalt' ? 192 : 64, y: 120.5, species, variant: 0, growth: 4, ...treeFrame(species, 0, 4),
  }))
  paintTrees(image, trees, groveSheet(), shade, -pad, -pad, 1, 1)
  const cache = new Map([[tileKey({ left: 0, top: 0, size }), { depth: packDepth(shade.depth, 0, size) }]])
  const strips = approachDepth(cache, size, 0, 0, { cx: 0, cy: 0, w: size, h: size })
  const bases = x => strips.filter((_, i) => i % 8 === 6 && strips[i - 6] === x)
  assert.deepEqual([...bases(64)], [120.5])
  assert.deepEqual(terrainContact(cache, size, { x: 64, y: 100 / projection }), { x: 64, y: 120.5 / projection, raised: true })
  const layout = { x: 60, y: 240, ornaments: [{ x: 4, y: 1, species: 'oak', variant: 16 }] }
  cache.values().next().value.art = [{ layout }]
  const garden = terrainContact(cache, size, { x: 64, y: 100 / projection })
  assert.deepEqual(inspectWorldGround(world, undefined, garden), { species: 'oak', variant: 16 })
  assert.ok(bases(192)[0] > bases(162)[0] + 4)
})

test('terrain inspection follows the opening grove and roads into the atlas and respects new craters', () => {
  const level = firstBattle(plan.seed, 3)
  const tree = center(level, level.terrain.cells.indexOf(ground.tree))
  const road = level.terrain.trail[0]
  for (const [point, expected] of [[tree, ground.tree], [road, 'road']]) {
    assert.equal(inspectLevelGround(level, point), expected)
    assert.equal(inspectWorldGround(world, undefined, point), expected)
  }
  const { x, y, pine, variant } = farmTrees(plan.seed, worldVersion)[0]
  assert.deepEqual(inspectWorldGround(world, undefined, { x, y, raised: true }), { ground: ground.tree, pine, variant })
  assert.equal(inspectWorldGround(world, undefined, { x: world.relief.grid.left - 1, y: 0 }), undefined)
  const flooded = materializeWorld({ ...plan, scars: [{ ...road, spell: 'moonfall', radius: 120, destroyed: [] }] })
  assert.equal(inspectWorldGround(flooded, undefined, road), ground.water)
})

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
    const density = battleDensity(frame, 1 / 2 ** atlasTileLevel(zoom))
    assert.ok(density > 0 && frame.w * density <= 4096 && frame.h * density <= 3072)
    assert.ok(Number.isInteger(frame.w * density) && Number.isInteger(frame.h * density))
  }
  assert.ok(inBattleReach({ x: 1152, y: 0 }, bounds))
  assert.ok(inBattleReach({ x: bounds.left - 1200, y: 0 }, bounds))
  assert.ok(!inBattleReach({ x: 0, y: bounds.bottom / projection + 2000 }, bounds))
})

test('panning past stalled sheets keeps later strokes and sends one expanded grid with local streets', async t => {
  // Node has no Vite asset loader. Exercise the sheet cache and defer the actual preload response.
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (!specifier.includes('.webp')) return next(specifier, context)
      return { shortCircuit: true, url: 'data:text/javascript,export default "' + specifier.split('/').at(-1) + '"' }
    },
  })
  t.after(() => hooks.deregister())
  const { createBattlefield } = await import('../src/world-battles.ts')
  const delayed = Promise.withResolvers()
  const sheet = Promise.withResolvers(), district = Promise.withResolvers()
  const errors = []
  let cityAttempts = 0
  const preloadedSheets = {
    demons: sheet.promise, 'demons-units': Promise.resolve(new Response()),
    humans: Promise.resolve(new Response()), 'humans-units': Promise.resolve(new Response()),
  }
  globalThis.window = { preloadedSheets }
  globalThis.createImageBitmap = async blob => blob
  globalThis.requestAnimationFrame = queueMicrotask
  t.after(() => {
    delete globalThis.window
    delete globalThis.createImageBitmap
    delete globalThis.requestAnimationFrame
  })

  const [city, farm, west, east, original] = [175876, 166412, 380984, 380992, 161824].map(id => plan.sites.find(s => s.id === id))
  // The recorded defenders still need the failed sheet, even if the new map changed factions.
  const neighbor = { ...original, race: farm.race }
  const restoredLayouts = new Map([[neighbor.id, worldDistrict(world, original)]])
  const layout = Promise.withResolvers()
  const commands = []
  const army = armyFor([impReward, { kind: 'unit', troop: unit.infantry }])
  assert.deepEqual(army.roster, [unit.worker, unit.infantry])
  let selected = army.roster[0]
  let workerTool = selected
  let tickOnReplay = false
  const record = (actions, tool) => {
    const stroke = createStroke(({ x, y, automatic }) => actions.push([automatic ?? 'summon', x, y, tool()]))
    const erase = ({ x, y }) => actions.push(['erase', x, y])
    return { stroke, erase }
  }
  const actions = [], expected = []
  const { stroke, erase } = record(actions, () => workerTool)
  const control = record(expected, () => selected)
  const strays = createStrays(assert.fail, () => false, assert.fail, () => {}, world.relief.grid)
  const field = createBattlefield({
    world: { plan, ...campaignSites(plan), bounds: districtBounds, approach: async (s, level) => approachGround(world, s, level),
      scarred: () => false },
    strays,
    restoredLayouts,
    source: async s => {
      if (s === neighbor) {
        await layout.promise
        return restoredLayouts.get(s.id)
      }
      if (s === city && ++cityAttempts === 1) return district.promise
      return worldDistrict(world, s)
    },
    prepare: async () => {},
    scene: { prepareSheet: () => true, prepareUnits: () => true, setUnits() {} },
    send(cmd) {
      if (tickOnReplay) stroke.hold()
      commands.push(structuredClone(cmd))
      if (cmd.type === 'select') {
        workerTool = cmd.tool
        stroke.setEraser(workerTool === 'eraser' ? erase : undefined)
      }
      if (cmd.type === 'stop') stroke.stop()
      if (cmd.type === 'suppress-hold') stroke.suppressHold()
      if (cmd.type === 'down' || cmd.type === 'move' || cmd.type === 'up') stroke.sample(cmd)
    },
    tool: () => selected, owned: new Map(),
    changed() {}, report: error => errors.push(error),
  })
  const select = tool => {
    selected = tool
    field.select(tool)
  }
  const sample = (type, { x, y }) => field.sample({ type, x, y })
  const tap = site => {
    sample('down', site)
    sample('up', site)
  }
  const regions = () => commands.filter(cmd => cmd.type === 'region')
  const checkReleased = expected => {
    assert.deepEqual(actions.splice(0).map(([action, x]) => [action, x]), expected)
    stroke.hold()
    assert.deepEqual(actions, [])
  }
  field.move([west], 1, army)
  await setImmediate()
  tap(west)
  select('eraser')
  tap(farm)
  select(army.roster[0])
  field.move([farm], 1, army)
  checkReleased([])
  await setImmediate()
  field.move([farm, west, neighbor], 1, army)
  await setImmediate()
  assert.equal('demons' in preloadedSheets, false)
  field.sample({ type: 'up', x: west.x, y: west.y })
  tap(west)
  tap(farm)
  field.move([farm], 1, army)
  tap(farm)
  const brush = commands.filter(cmd => cmd.type === 'down' || cmd.type === 'up')
  assert.deepEqual(brush.map(cmd => [cmd.type, cmd.x]), [['down', farm.x], ['up', farm.x], ['down', farm.x], ['up', farm.x]])

  checkReleased([['summon', farm.x], ['summon', farm.x]])

  const restart = { x: farm.x + 82, y: farm.y }
  field.move([farm, west, neighbor], 1, army)
  await setImmediate()
  sample('down', farm)
  sample('move', west)
  sample('move', restart)
  sample('up', neighbor)
  select('eraser')
  sample('down', farm)
  checkReleased([['summon', farm.x]])
  sheet.reject(new Error('sheet unavailable'))
  await setImmediate()
  assert.match(errors.shift().message, /sheet unavailable/)
  stroke.hold()
  sample('up', farm)
  checkReleased([['summon', restart.x], ['erase', farm.x], ['erase', farm.x], ['erase', farm.x]])
  preloadedSheets.demons = delayed.promise
  field.move([farm, west, neighbor], 1, army)
  tap(neighbor)
  tap(farm)
  await setImmediate()
  assert.equal(preloadedSheets.demons, delayed.promise)
  checkReleased([['erase', farm.x], ['erase', farm.x]])
  layout.resolve()

  field.move([farm, city], 1, army)
  select(army.roster[0])
  sample('down', farm)
  sample('move', city)
  district.reject(new Error('district unavailable'))
  await setImmediate()
  assert.equal(errors.shift().message, 'district unavailable')
  checkReleased([['summon', farm.x]])
  field.move([farm, city], 1, army)
  sample('move', city)
  sample('move', restart)
  stroke.hold()
  sample('up', restart)
  checkReleased([['summon', restart.x], ['hold', restart.x]])
  assert.equal(cityAttempts, 1)

  field.move([farm, west, neighbor], 1, army)
  tap(west)
  sample('down', farm)
  sample('move', neighbor)
  field.move([farm, neighbor], 1, army)
  checkReleased([['summon', farm.x]])
  field.move([farm], 1, army)
  checkReleased([])
  sample('move', restart)
  sample('up', restart)
  checkReleased([['summon', restart.x]])

  field.move([farm, west], 1, army)
  tap(west)
  tap(farm)
  select('eraser')
  sample('down', farm)
  field.endStroke()
  select(army.roster[0])
  sample('down', farm)
  field.cancelStroke()
  checkReleased([])
  field.move([farm], 1, army)
  checkReleased([['summon', farm.x], ['erase', farm.x], ['erase', farm.x]])

  field.move([city], 1, army)
  await setImmediate()
  const entry = commands.findLast(cmd => cmd.type === 'region').add[0]
  assert.equal(entry.id, city.id)
  const { level, ground } = field.districts.get(city.id)
  assert.ok(level.terrain.streets.length && ground.width > level.width)
  assert.equal(entry.level.terrain, undefined)
  assert.equal(entry.field.terrain.world, undefined)
  assert.deepEqual(entry.field.terrain.cells, ground.terrain.cells)
  assert.deepEqual(entry.field.terrain.streets, level.terrain.streets)
  field.move([farm], 1, army)
  tap(farm)
  select('eraser')
  tap(farm)
  field.move([city, farm], 1, army)
  assert.equal(regions().length, 3)
  checkReleased([])
  field.present({ regionRevision: 2 })
  assert.deepEqual(regions().map(r => r.revision), [1, 2, 3, 4])
  assert.deepEqual(regions().at(-1).sites.map(s => s.id), [city.id, farm.id])
  checkReleased([['summon', farm.x], ['erase', farm.x], ['erase', farm.x]])
  field.present({ regionRevision: 2 })
  assert.equal(regions().length, 4)

  select(army.roster[0])
  field.move([farm], 1, army)
  const draw = (type, point) => {
    sample(type, point)
    control.stroke.sample({ type, x: point.x, y: point.y })
  }
  const match = () => assert.deepEqual(actions.splice(0), expected.splice(0))
  const bend = { x: farm.x - 13, y: farm.y + 7 }
  draw('down', farm)
  draw('move', bend)
  match()
  field.move([farm, city], 1, army)
  draw('up', { x: farm.x - 63, y: farm.y + 29 })
  checkReleased([])
  field.move([farm], 1, army)
  match()
  checkReleased([])

  const others = plan.sites.filter(s => s.race === farm.race && s !== city && s !== farm).slice(0, 17)
  field.move(others, 1, army)
  tap(others[0])
  await setImmediate()
  assert.equal(regions().length, 5)
  assert.ok(field.districts.size > 16 && field.districts.has(city.id) && field.districts.has(farm.id))
  field.suspend()
  field.present({ regionRevision: 5 })
  assert.equal(regions().length, 5)
  assert.deepEqual([...field.districts.keys()], [farm.id])
  field.move([farm, west, neighbor], 1, army)
  await setImmediate()
  checkReleased([])

  sample('down', farm)
  sample('move', neighbor)
  field.cancelStroke()
  checkReleased([['summon', farm.x]])

  // An up can be the first event in a district that has not loaded yet.
  draw('down', farm)
  draw('move', bend)
  match()
  draw('up', neighbor)
  checkReleased([])
  select('eraser')
  control.stroke.setEraser(control.erase)
  draw('down', neighbor)
  draw('move', bend)
  field.endStroke()
  control.stroke.sample({ type: 'up', ...bend })
  select(army.roster[0])
  control.stroke.setEraser(undefined)
  sample('down', farm)
  field.cancelStroke()
  draw('down', farm)
  draw('move', bend)
  draw('move', neighbor)
  draw('up', { x: neighbor.x + 31, y: neighbor.y - 17 })
  checkReleased([])
  delayed.resolve(new Response())
  await setImmediate()
  assert.ok(field.districts.has(neighbor.id))
  assert.ok(expected.length > 300)
  match()
  checkReleased([])

  // Removing the stalled tap should immediately replay the ready part of the held drag.
  field.present({ regionRevision: regions().at(-1).revision })
  field.move([west, city, east], 1, army)
  tap(city)
  draw('down', west)
  draw('move', { x: west.x - 12, y: west.y + 5 })
  const prefix = expected.splice(0)
  draw('move', east)
  select(unit.infantry)
  tickOnReplay = true
  checkReleased([])
  field.move([west, east], 1, army)
  assert.deepEqual(actions.splice(0), prefix)
  checkReleased([])
  await setImmediate()
  tickOnReplay = false
  assert.equal(commands.findLast(cmd => cmd.type === 'select').tool, unit.infantry)
  assert.ok(!field.districts.has(city.id) && field.districts.has(east.id))
  assert.deepEqual(regions().at(-1).sites.map(s => s.id), [west.id, east.id])
  assert.ok(actions.length && actions.every(action => action[3] === unit.worker))
  match()
  stroke.hold()
  control.stroke.hold()
  assert.deepEqual(actions, [['hold', east.x, east.y, unit.infantry]])
  draw('up', { x: east.x - 17, y: east.y + 22 })
  match()
  checkReleased([])
  assert.deepEqual(errors, [])

  const caster = armyFor([impReward, { kind: 'spell', id: 'arrowStorm' }])
  const count = regions().length
  field.move([], 2, caster)
  field.move([], 2, caster)
  assert.ok(field.connected)
  assert.equal(regions().length, count + 1)
  assert.deepEqual(regions().at(-1).sites, [])
  assert.deepEqual(regions().at(-1).add, [])

  // Target a distant district at icon scale. It must simulate without an art upload.
  const ocean = { x: worldWidth, y: worldHeight }
  field.move([], 2, caster, ocean)
  assert.ok(await field.prepareCast(city, undefined, 'arrowStorm'))
  const last = () => regions().at(-1)
  assert.equal(last().visible, 0)
  assert.ok(last().add.some(entry => entry.id === city.id))
  assert.ok(!field.districts.has(city.id))
  field.present({ regionRevision: last().revision })
  field.observe({ summonTick: 90, fighting: [city.id] })
  assert.ok(last().sites.some(site => site.id === city.id))
  field.present({ regionRevision: last().revision })
  field.observe({ summonTick: 91, fighting: [] })
  assert.deepEqual(last().sites, [])
  field.follow(east)
  await setImmediate()
  assert.ok(last().sites.some(site => site.id === east.id))
  assert.equal(last().visible, 0)
  field.present({ regionRevision: last().revision })
  field.move([east], 2, caster, east)
  assert.equal(last().visible, 1)
  assert.equal(last().sites[0].id, east.id)
  assert.ok(!last().add.some(entry => entry.id === east.id))

  // A single idle summon can wake a distant guardian at icon scale.
  const metropolis = plan.sites.find(site => site.kind === 'Metropolis')
  strays.equip(unit.worker)
  strays.restore(new Float64Array([metropolis.x, metropolis.y, unit.worker, metropolis.x, metropolis.y, 0]))
  field.move([], 3, caster, ocean)
  await setImmediate()
  const guardian = last().add.find(entry => entry.id === metropolis.id)
  assert.ok(guardian.level.guardianTerritory.length)
  assert.equal(last().visible, 0)
  const occupancy = () => commands.findLast(cmd => cmd.type === 'guardian-occupancy').sites
  assert.deepEqual(occupancy(), [metropolis.id])
  strays.joined([strays.troops[0].id])
  field.observe({ summonTick: 92 })
  assert.deepEqual(occupancy(), [])
})

test('open-country troops survive zoom while pending summons, recalls and battle transfers stay distinct', async () => {
  const ground = Promise.withResolvers()
  const accepted = Promise.withResolvers()
  let released
  const strays = createStrays(assert.fail, () => false, cmd => {
    if (cmd.type === 'summon') {
      assert.equal(cmd.slot, unit.infantry)
      cmd.reply.postMessage(true)
    } else if (cmd.type === 'finish-summon') accepted.resolve(cmd.placed)
    else if (cmd.type === 'leave-country') released = cmd.id
    else assert.fail(cmd.type)
  }, () => {}, world.relief.grid)
  strays.equip(unit.worker)
  strays.connect({ openGround: () => ground.promise })
  const tap = (x, tool) => {
    for (const type of ['down', 'up']) strays.sample({ type, x, y: 0 }, tool)
  }
  const army = () => strays.troops.map(t => [t.x, t.slot])
  tap(-100, unit.worker)
  strays.setDetailed(false)
  strays.setDetailed(true)
  tap(0, unit.worker)
  tap(100, unit.worker)
  tap(5, 'eraser')
  tap(0, unit.infantry)
  tap(-200, unit.worker)
  strays.setMagic([{ kind: 'iceWall', x: -210, y: -50, end: { x: -190, y: 50 }, radius: 7 }])
  ground.resolve(true)
  const reserved = await accepted.promise
  assert.equal(reserved, strays.troops[1].id)
  assert.deepEqual(army(), [[100, unit.worker], [0, unit.infantry]])
  strays.setMagic(undefined)
  tap(100, 'eraser')
  assert.ok(strays.troops[0].erased !== undefined)
  assert.equal(strays.troops[1].erased, undefined)
  tap(200, unit.worker)
  const peasant = armySlot('humans', unit.worker)
  tap(300, peasant)
  await setImmediate()
  const joining = strays.troops.find(t => t.x === 200)
  strays.move(false)
  strays.joined([joining.id])
  let returning
  const restored = createStrays(assert.fail, () => false, cmd => { returning = cmd }, assert.fail, world.relief.grid)
  restored.equip(unit.worker)
  restored.restore(structuredClone(strays.save()))
  assert.deepEqual(restored.troops.map(t => [t.x, t.slot]), [[0, unit.infantry], [300, peasant]])
  assert.deepEqual(returning, { type: 'restore-country', troops: [{ id: restored.troops[0].id, slot: unit.infantry }] })
  assert.deepEqual(restored.save(), strays.save())
  strays.advance(performance.now() + 1000, false)
  assert.deepEqual(army(), [[0, unit.infantry], [300, peasant]])
  strays.move(true)
  assert.deepEqual(army(), [[0, unit.infantry], [300, peasant]])
  strays.setDetailed(false)
  const revision = strays.areaRevision
  strays.setWizard({ x: wizardRadius + 1, y: 0 })
  strays.advance(performance.now() + 2000, false)
  assert.equal(released, reserved)
  assert.ok(strays.areaRevision > revision)
  const areas = [...strays.areas()]
  assert.equal(areas.length, 1)
  assert.ok(Math.abs(areas[0].point.x - 300) <= areas[0].margin)
  assert.deepEqual(army(), [[300, peasant]])
})

test('open-country Fireball releases casualties once and keeps survivors wounded through reload and regroup', () => {
  const [peasant, archer, infantry] = [unit.worker, unit.archer, unit.infantry].map(id => armySlot('humans', id))
  const commands = []
  function load(data) {
    const strays = createStrays(assert.fail, () => false, cmd => commands.push(cmd), assert.fail, world.relief.grid)
    strays.equip(peasant)
    strays.restore(data)
    return strays
  }
  const center = { x: 0, y: 0, tick: 20 }
  const strays = load(new Float64Array([
    -20, 0, archer, -20, 0, 1,
    20, 0, archer, 20, 0, 1,
    0, 20, infantry, 0, 20, 1,
    0, -20, infantry, 0, -20, 0,
    100, 0, peasant, 100, 0, 1,
  ]))
  const [west, east, mobile, shore, safe] = strays.troops
  const { radius, damage } = spellStats('fireball')
  const losses = strays.fireball(center, radius, damage, fireballKnockback)
  assert.deepEqual([...losses], [['fallen:15602', 2]])
  assert.deepEqual([west.blastAngle, east.blastAngle], [Math.PI, 0])
  assert.ok(mobile.y > 20 && mobile.y <= 20 + idleRadius)
  assert.equal(shore.y, -20)
  assert.equal(safe.damage, 0)
  assert.equal(strays.fireball(center, radius, 8, 0).size, 0)
  assert.deepEqual(commands.filter(cmd => cmd.type === 'leave-country').map(cmd => cmd.id).sort(), [west.id, east.id])
  const restored = load(strays.save())
  assert.equal(restored.troops.length, 3)
  assert.deepEqual([...restored.fireball({ ...shore, tick: 30 }, 1, damage, 0)], [['fallen:10863', 1]])
  const displaced = restored.nearTown(center, { width: 64, height: 64 })
  assert.deepEqual(displaced.map(t => [t.slot, t.damage, t.y]), [[infantry, damage + 8, mobile.y]])
  restored.regroup(() => true)
  const join = commands.at(-1)
  assert.equal(join.type, 'join')
  assert.deepEqual(join.troops.map(t => [t.slot, t.damage]), [[infantry, damage + 8], [peasant, undefined]])
  restored.joined(join.troops.map(t => t.id))
  assert.equal(restored.fireball(center, 200, 200, fireballKnockback).size, 0)
})

test('a bent ice wall displaces idle troops along its arms and leaves the space between them open', async () => {
  const strays = createStrays(assert.fail, () => false, assert.fail, assert.fail, world.relief.grid)
  strays.equip(unit.worker)
  strays.connect({ openGround: async point => point.x > -10 })
  strays.restore(new Float64Array([
    0, 40, unit.worker, 0, 40, 1,
    -6, 40, unit.worker, -6, 40, 1,
    32, 32, unit.worker, 32, 32, 1,
  ]))
  const [pushed, neighbor, clear] = strays.troops
  const path = [{ x: 0, y: 0 }, { x: 0, y: 64 }, { x: 64, y: 64 }]
  const wall = { kind: 'iceWall', ...path[0], end: path[2], path, radius: 14, tick: 12 }
  strays.setDetailed(false)
  strays.setMagic([wall])
  await setImmediate()
  assert.ok(pushed.x >= wall.radius + pushed.radius)
  assert.deepEqual(pushed.home, { x: pushed.x, y: pushed.y })
  assert.equal(strays.blockedByIce(neighbor, neighbor.radius), false)
  assert.ok(Math.hypot(pushed.x - neighbor.x, pushed.y - neighbor.y) >= pushed.radius + neighbor.radius)
  assert.deepEqual([clear.x, clear.y], [32, 32])
  assert.equal(strays.blockedByIce(clear, clear.radius), false)
  assert.equal(strays.blockedByIce({ x: 50, y: 64 }, clear.radius), true)
  strays.setMagic(undefined)
  assert.equal(strays.blockedByIce({ x: 50, y: 64 }, clear.radius), false)
})

test('open-country ice stops knockback and healing reaches only wounded troops inside the wave', () => {
  const strays = createStrays(assert.fail, () => false, assert.fail, assert.fail, world.relief.grid)
  strays.equip(unit.worker)
  strays.restore(new Float64Array([15, 0, unit.worker, 15, 0, 1, -15, 0, unit.worker, -15, 0, 1]))
  const [east, west] = strays.troops
  const x = east.x + east.radius + 8
  strays.setMagic([{ kind: 'iceWall', x, y: -50, end: { x, y: 50 }, radius: 7 }])
  strays.fireball({ x: 0, y: 0, tick: 5 }, 36, 4, fireballKnockback)
  assert.equal(east.x, 15)
  assert.ok(west.x < -15)
  strays.heal({ ...east, tick: 10 }, 10, 3)
  assert.deepEqual([east.damage, west.damage], [1, 4])
  assert.deepEqual([east.bar.until, west.bar.until], [10 + healthBarTicks, 5 + healthBarTicks])
  strays.setMagic(undefined)
  strays.fireball({ x: 0, y: 0, tick: 15 }, 36, 1, fireballKnockback)
  assert.ok(east.x > 15)
  strays.heal({ ...east, tick: 20 }, 10, 50)
  strays.heal({ ...east, tick: 25 }, 10, 50)
  assert.equal(east.damage, 0)
  assert.deepEqual(east.bar, { until: 20 + healthBarTicks, fraction: 1 })
  assert.equal(strays.nearTown(east, { width: 64, height: 64 }).find(t => t.id === east.id).hurtUntil, east.bar.until)
})

test('long approaches respect body width and cannot cut a corner between a tree and high ground', () => {
  const cols = 10, rows = 18
  const cells = Array(cols * rows).fill(ground.grass)
  const corner = cells.length - 1
  cells[corner - 1] = ground.tree
  cells[corner - cols] = ground.high
  const level = { width: cols * tile, height: rows * tile, terrain: { cells, trail: [] } }
  const nav = navigation(level, (x, y, size) => !obstruction(level, x, y, size), () => true)
  const { x, y } = center(level, cols + 7)
  const end = { x, y: level.height / 2 - tile }
  assert.ok(nav.clear(x, y, end, tile / 2))
  assert.ok(!nav.clear(x, y, end, tile / 2 + .5))
  const goal = center(level, corner)
  assert.equal(nav.reachableApproach(goal.x, y, goal, 4.5, undefined), undefined)
})

test('distant Imps cross the farm boundary and damage the hut without walking through trees', () => {
  const arena = worldDistrict(world, plan.capital)
  const field = approachGround(world, plan.capital, arena)
  const hut = { ...generateLevel(plan.seed, 1).buildings[0], garrison: undefined }
  const battle = createHorde({ ...arena, guards: [], buildings: [hut], roaming: true }, 1, unitCatalogs.demons)
  battle.expand(field)
  battle.spawn({ x: 0, y: -585 })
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
  assert.deepEqual(atlasPlan(planWorld(plan.seed, 3)), packed)
  const atlas = materializeWorld(structuredClone(packed))
  assert.deepEqual(atlas.roads, world.roads)
  assert.deepEqual(worldDistrict(atlas, plan.sites[4]), worldDistrict(world, plan.sites[4]))

  const owned = new Map()
  const { frontier } = campaignSites(plan)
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

test('shifted worlds keep the opening central and preserve the zoom anchor at full zoom out', () => {
  const frame = { left: -1000, right: 1000, top: -577, bottom: 577 }
  const centers = new Set()
  for (const seed of [401, 64, 417, 1234]) {
    const grid = worldGrid(seed, 4)
    const { left, right, top, bottom, centerX, centerY } = grid
    centers.add(centerX + ',' + centerY)
    assert.ok(Math.abs(centerX) < grid.worldWidth / 10 && Math.abs(centerY) < grid.worldHeight / 10)
    const bounds = { left, right, top: top * projection, bottom: bottom * projection }
    const fit = fitAtlas(bounds, frame, .03)
    assert.ok(grid.worldHeight * projection * fit.zoom > 1100)
    const cursor = { x: 250, y: -125 }
    const start = { x: right - grid.worldWidth / 4, y: fit.y, zoom: fit.zoom * 2 }
    const out = zoomAt(start, cursor, cursor, .5)
    const view = constrainView(out, { bounds, min: fit.zoom, max: 10 }, 2000, 1154)
    assert.equal(view.zoom, fit.zoom)
    assert.deepEqual(zoomAt(view, cursor, cursor, 2), start)
  }
  assert.ok(centers.size > 1)
})

test('new capitals use the middle half of each axis and start on connected land after lakes form', () => {
  const positions = Array.from({ length: 512 }, (_, seed) => {
    const grid = worldGrid(seed, 5)
    return [-grid.left / grid.worldWidth, -grid.top / grid.worldHeight]
  })
  for (const axis of [0, 1]) {
    const offsets = positions.map(p => p[axis])
    assert.equal(Math.min(...offsets), .25)
    assert.equal(Math.max(...offsets), .75)
  }

  for (const seed of [401, 6]) {
    const generated = planWorld(seed, 5)
    const atlas = materializeWorld(structuredClone(atlasPlan(generated)))
    const { grid, elevation } = atlas.relief
    const cells = new Set([grid.gridIndex(0, 0)])
    let dry = 0
    for (const cell of cells) {
      const { x, y } = grid.gridPoint(cell)
      const z = elevation(x, y)
      assert.equal(Math.fround(z), generated.drainage.heights[cell])
      if (z <= 0 || atlas.water.stillWater(x, y, z) >= 0) continue
      if (++dry === 3072) break
      grid.gridNeighbors(cell, (next, distance) => {
        if (distance === 1) cells.add(next)
      })
    }
    assert.equal(dry, 3072)
    const village = atlas.sites[1]
    assert.equal(village.difficulty, 2)
    assert.deepEqual(worldDistrict(atlas, village), worldDistrict(materializeWorld(generated), village))
  }
})

test('new campaigns offer three wooden settlements of increasing size near the defended Human Metropolis', () => {
  for (const seed of [18, 72, 417]) {
    const { layout, mode } = freshCampaign(seed, false)
    const world = materializeWorld(planWorld(seed, layout, { mode }))
    const [capital, village] = world.sites
    const sites = campaignSites(world)
    const city = sites.at(-2, 0)
    assert.equal(city.kind, 'Metropolis')
    assert.equal(city.race, 'humans')
    assert.ok(Math.hypot(city.x, city.y) < 2700)
    const farm = sites.at(-3, 0)
    assert.ok(farm.x * city.x + farm.y * city.y < 0)
    function woodenCount(site) {
      const level = worldDistrict(world, site)
      const structures = [...level.buildings, ...level.towers]
      if (level.cityWall) assert.equal(level.cityWall.material, materialId.wood)
      assert.ok(structures.every(b => b.material === materialId.wood))
      return structures.length
    }
    for (const [site, kind, min, max] of [
      [farm, 'Farmstead', 1, 4], [sites.at(-3, 1), 'Village', 5, 7], [sites.at(-3, 2), 'Village', 10, 15],
    ]) {
      assert.equal(site.kind, kind)
      assert.ok(Math.hypot(site.x, site.y) < 2700)
      const count = woodenCount(site)
      assert.ok(count >= min && count <= max)
    }
    for (const race of ['humans', 'demons']) {
      const ordinary = world.sites.find(s => s.col >= 0 && s.kind === 'Village' && s.race === race && defenseTier(s) === 8)
      woodenCount(ordinary)
    }
    const town = world.sites.find(s => s.kind === 'Town')
    assert.equal(worldDistrict(world, town).buildings[0].material, materialId.stone)
    const district = worldDistrict(world, city)
    assert.equal(district.fort.moat, 'tiered')
    assert.equal(materialFor(siteMaterial(district, 0)).art, 'stone')
    assert.ok(district.guards.some(g => g.creature.id === unit.legendary))
    assert.deepEqual([capital.difficulty, village.difficulty], [1, 2])
  }
})

test('layout 12 campaigns and Free Play retain stone in stronger villages', () => {
  for (const mode of ['campaign', 'freePlay']) {
    const layout = mode === 'campaign' ? 12 : freshCampaign(0, false, mode).layout
    const world = materializeWorld(planWorld(0, layout, { mode }))
    assert.equal(campaignSites(world).at(-3, 1), undefined)
    const site = world.sites.find(s => s.kind === 'Village' && defenseTier(s) === 8)
    assert.equal(worldDistrict(world, site).buildings[0].material, materialId.stone)
  }
})

test('only the campaign gives the western village a lone hut, mill and small guard', () => {
  const village = world.sites[1]
  const district = worldDistrict(world, village)
  const { buildings, towers, guards, terrain } = district
  assert.equal(district.race, 'humans')
  assert.deepEqual([...buildings, ...towers].map((_, i) => [siteSpec(district, i).art, materialFor(siteMaterial(district, i)).art]),
    [['hut', 'wood'], ['mill', 'wood']])
  assert.ok(Math.hypot(towers[0].x - buildings[0].x, (towers[0].y - buildings[0].y) * projection) >= 128)
  assert.ok(terrain.plots.length >= 2)
  assert.deepEqual(guards.map(g => g.creature.id), [unit.infantry, ...Array(5).fill(unit.worker)])

  const free = materializeWorld(planWorld(plan.seed, 3, { mode: 'freePlay' }))
  assert.equal(worldDistrict(free, free.sites[0]).guards.length, 0)
  const regular = worldDistrict(free, free.sites[1])
  assert.ok(regular.buildings.length + regular.towers.length >= 5)
  const campaign = { seed: plan.seed, layout: 3, battle: village }
  const arena = recordBattleArena(campaign, regular)
  const recorded = { id: village.id, ...restoreBattleArena(arena) }
  assert.deepEqual(recordBattleArena(campaign, worldDistrict(world, village, true, recorded)), arena)
})

test('mill yards fill open ground on the outskirts and leave roads and paths clear', () => {
  const { seed, layout } = freshCampaign(417, false)
  const region = materializeWorld(planWorld(seed, layout))
  for (const id of [166460, 104440, 119568]) {
    const site = region.sites.find(s => s.id === id)
    const level = worldDistrict(region, site)
    const sites = [...level.buildings, ...level.towers]
    const mill = sites.find((_, i) => siteSpec(level, i).plot)
    const { plots, world: { roads, paths } } = level.terrain
    assert.ok(plots.length >= (level.cityWall ? 15 : 54))
    assert.ok(sites.every(p => p === mill || Math.hypot(p.x - mill.x, p.y - mill.y) > 110))
    if (level.cityWall) assert.ok(!insideCity(level.cityWall, mill.x, mill.y, 0))
    for (const [i, p] of plots.entries()) {
      assert.equal(p.width, 56)
      assert.equal(p.height, 64)
      const size = p.width / 2
      assert.equal(obstruction(level, p.x, p.y, size), undefined)
      assert.ok(segmentDepth(site.x + p.x, site.y + p.y, [...roads, ...paths]) <= -size - 3)
      assert.ok(plots.slice(0, i).every(q => Math.abs(p.x - q.x) + Math.abs(p.y - q.y) >= size + q.width / 2))
    }
    const arena = recordBattleArena({ seed, layout, battle: site }, level)
    assert.deepEqual(restoreBattleArena(arena).terrain.plots, plots)
  }
})

test('island and mainland campaigns keep the same terrain in the atlas and outlying battles', () => {
  const fractions = []
  for (const seed of [401, 64]) {
    const generated = planWorld(seed, 4)
    const { heights } = generated.drainage
    fractions.push(heights.filter(z => z > 0).length / heights.length)
    const atlas = materializeWorld(structuredClone(atlasPlan(generated)))
    const site = atlas.sites.reduce((a, b) => a.y > b.y ? a : b)
    assert.ok(site.y > worldHeight / 2)
    assert.equal(atlas.indexAt(site.x, site.y), site.cell)
    assert.deepEqual(worldDistrict(atlas, site), worldDistrict(materializeWorld(generated), site))
    assert.deepEqual(districtOverview(atlas, site), districtOverview(materializeWorld(generated), site))
    assert.equal(atlas.sites[1].difficulty, 2)
  }
  assert.ok(fractions[1] - fractions[0] > .3)
})

test('layout 3 keeps seeded road shoulders, bridge ends and roadside trees after atlas reconstruction', () => {
  const atlas = materializeWorld(structuredClone(atlasPlan(plan)))
  const road = (from, to) => atlas.roads.find(r => r.a.id === from && r.b.id === to).pieces
  const narrow = road(226252, 226260), wide = road(271628, 277568)
  assert.equal(narrow[22].radius, 11)
  assert.equal(narrow[22].bridge, false)
  assert.equal(wide[0].radius, 15)
  assert.equal(wide[71].bridge, true)
  const cells = id => worldDistrict(atlas, atlas.sites.find(s => s.id === id)).terrain.cells
  assert.equal(cells(185372)[239], ground.grass)
  assert.equal(cells(180528)[107], ground.tree)
})

test('a rebuilt clearing regenerates from the final town alone and keeps the original terrain and roads', () => {
  const live = materializeWorld(structuredClone(atlasPlan(plan)))
  const site = live.sites[0]
  const start = { id: site.id, race: 'humans', level: 1 }
  applyTown(live, site, start)
  const hamlet = worldDistrict(live, site)
  assert.equal(hamlet.buildings.length + hamlet.towers.length, 1)
  assert.ok(hamlet.guards.length)
  const { x, y } = hamlet.buildings[0]
  const [landing] = finishRoute(wizardLanding(live, undefined, { x, y }))
  assert.ok(landing && inWizardRange(landing, site))
  assert.notDeepEqual(landing, { x, y })
  assert.deepEqual(finishRoute(wizardLanding(live, undefined, landing)), [landing])
  const town = { id: site.id, race: 'demons', level: townCapacity(site) }
  applyTown(live, site, town)
  const city = worldDistrict(live, site)
  assert.equal(city.race, town.race)
  assert.deepEqual(districtOverview(live, site), { difficulty: town.level, materials: districtMaterials(city) })
  assert.ok(city.towers.length > 10)
  assert.equal(city.biome, hamlet.biome)
  assert.equal(site.kind, plan.capital.kind)
  const restored = materializeWorld(structuredClone(atlasPlan(plan)))
  applyTown(restored, restored.sites[0], town)
  const regenerated = worldDistrict(restored, restored.sites[0])
  assert.deepEqual(regenerated.towers, city.towers)
  assert.deepEqual(regenerated.terrain.cells, city.terrain.cells)
  assert.deepEqual(atlasNetworks(restored)(restored.sites[0]).streets, city.terrain.streets)
  assert.throws(() => applyTown(live, site, { ...town, level: town.level * 2 }), /Invalid town/)
})

test('settlement materials include towers, stone ramparts and wooden doors on stone gates', () => {
  const wooden = generateLevel(417, 5)
  assert.deepEqual(districtMaterials({ ...wooden, fort: undefined }), ['wood'])
  assert.deepEqual(districtMaterials(wooden), ['wood', 'stone'])
  const stone = generateLevel(417, 7)
  assert.deepEqual(districtMaterials({ ...stone, towers: [], fort: undefined }), ['stone'])
  assert.deepEqual(districtMaterials({ ...stone, fort: undefined }), ['wood', 'stone'])
  assert.deepEqual(districtMaterials({ ...stone, towers: [] }), ['wood', 'stone'])
})

test('settlement ratings follow the occupied district and cannot change its defenses', () => {
  const scores = new Map()
  for (const site of plan.sites.slice(2)) {
    const { difficulty: score, materials } = districtOverview(world, site)
    assert.equal(woodenBuildings(site.kind, defenseTier(site), world.relief.layout, plan.mode), !materials.includes('stone'))
    assert.ok(score > 2)
    assert.equal(defenseTier({ ...site, x: 0, y: 0, difficulty: 999 }), defenseTier(site))
    const scale = site.footprint.scale
    if (!scores.has(scale)) scores.set(scale, [])
    scores.get(scale).push(score)
  }
  assert.ok(Math.max(...scores.get('farm')) < Math.min(...scores.get('town')))
  assert.ok(Math.max(...scores.get('village')) < Math.min(...scores.get('city')))
  assert.ok(Math.max(...scores.get('town')) < Math.min(...scores.get('citadel')))
  assert.ok(Math.max(...scores.get('citadel')) < Math.min(...scores.get('metropolis')))
  const site = plan.sites.find(s => s.kind === 'Citadel')
  const level = worldDistrict(world, site)
  const recorded = { id: site.id, ...restoreBattleArena(recordBattleArena({ seed: plan.seed, layout: 3, battle: site }, level)) }
  const overview = districtOverview(world, site)
  assert.deepEqual(districtOverview(world, site, recorded), overview)
  for (const reduced of [{ guards: [] }, { towers: [] }, { cityWall: undefined }, { fort: undefined }]) {
    assert.ok(districtOverview(world, site, { ...recorded, ...reduced }).difficulty < overview.difficulty)
  }
})

test('large districts cluster around connected citadels and smaller settlements have room for building lots', () => {
  const other = materializeWorld(planWorld(72, 3))
  assert.notDeepEqual(other.sites, plan.sites)
  for (const candidate of [world, other]) {
    const { sites, roads, relief, water, fire, rockAt } = candidate
    for (const [scale, minimum] of [['farm', 2], ['village', 5], ['town', 15], ['city', 35]]) {
      const site = sites.find(s => s.id > 1 && s.footprint.scale === scale)
      assert.ok(site, `seed ${candidate.seed} has no ${scale} outside the opening`)
      const capacity = settlementPlan(candidate, site).lots.length + 1
      assert.ok(capacity >= minimum, `seed ${candidate.seed}, ${scale} ${site.id} fits ${capacity} of ${minimum} buildings`)
    }
    const cities = sites.filter(s => s.kind === 'Metropolis')
    assert.ok(cities.length >= 3 && cities.length <= 5)
    assert.equal(new Set(cities.map(s => s.race)).size, 2)
    const aspects = []
    for (const city of cities) {
      const { cityWall, fort } = settlementPlan(candidate, city)
      assert.equal(fort.moat, 'tiered')
      const perimeter = citySections(cityWall).filter(w => w.zones === (outside | north))
      assertClosedRing(perimeter)
      const axes = perimeter.map(p => fortPoint(cityWall.center, p.x, p.y, cityGeometry))
      const [width, height] = ['x', 'y'].map(k => Math.max(...axes.map(p => p[k])) - Math.min(...axes.map(p => p[k])))
      aspects.push(Math.max(width, height) / Math.min(width, height))
      const approaches = roads.flatMap(({ a, b }) => a === city ? [b] : b === city ? [a] : [])
      const forts = approaches.filter(s => s.kind === 'Outpost')
      assert.ok(forts.length >= 2 && forts.length <= 4)
      assert.ok(forts.every(s => s.race === city.race && s.id !== city.id && settlementPlan(candidate, s).cityWall))
    }
    assert.ok(Math.max(...aspects) > 1.4 && Math.min(...aspects) < 1.2)
    const centers = sites.filter(s => s.kind === 'Citadel')
    assert.ok(centers.length >= 8 && centers.length <= 12)
    assert.deepEqual(sites.slice(0, 2).map(s => s.kind), ['Farmstead', 'Village'])
    for (const center of centers) {
      assert.equal(center.footprint.scale, 'citadel')
      assert.ok(roads.filter(r => r.a === center || r.b === center).length >= 2)
    }
    const rural = s => s.kind === 'Farmstead' || s.kind === 'Village'
    assert.ok(sites.filter(rural).length > .8 * sites.length)
    const near = [], far = []
    for (const site of sites) {
      const { radius } = site.footprint
      const distance = s => Math.hypot(s.x - site.x, s.y - site.y)
      const nearest = Math.min(...centers.map(distance))
      if (nearest > 0 && nearest < 5000) near.push(site)
      if (nearest > 12000) far.push(site)
      for (const neighbor of sites) {
        if (site !== neighbor) assert.ok(distance(neighbor) >= radius + neighbor.footprint.radius + 288)
      }
      for (let i = 0; i < 8; i++) {
        const dryCore = site.bank || site.cliff ? 64 : radius
        const x = site.x + dryCore * Math.cos(i * Math.PI / 4), y = site.y + dryCore * Math.sin(i * Math.PI / 4)
        const wet = water.wetness(x, y, relief.elevation(x, y))
        assert.ok(wet < -5 && fire(x, y, relief.inferno(x, y), wet) < 0 && !rockAt(x, y, 0))
      }
    }
    const urbanShare = group => group.filter(s => !rural(s)).length / group.length
    assert.ok(urbanShare(far) > 0 && urbanShare(near) > 2 * urbanShare(far))
  }
})

test('street cuts retain both ends and paving phase of a passing road', () => {
  const piece = { a: { x: 80, y: 58 }, b: { x: 120, y: 58 }, radius: 11, bridge: false, surface: 'paving', offset: 75 }
  const { roads, approaches } = clipSettlementRoads({ x: 100, y: 50 }, 10, [piece])
  assert.deepEqual(roads, [
    { ...piece, b: { x: 94, y: 58 } },
    { ...piece, a: { x: 106, y: 58 }, offset: 101 },
  ])
  assert.deepEqual(approaches.map(({ x, y }) => [x, y]), [[-6, 8], [6, 8]])
})

test('district streets reach the plaza through gates and leave dry, accessible building rows', () => {
  const atlas = materializeWorld(structuredClone(atlasPlan(plan)))
  const key = p => p.x + ',' + p.y
  const scales = new Set(), materials = new Set()
  for (const site of world.sites.slice(1)) {
    const scale = site.footprint.scale
    if (scales.has(scale) && materials.size === 2 && !['citadel', 'city', 'metropolis'].includes(scale)) continue
    const district = settlementPlan(world, site)
    const { keep, streets, edge, plaza, cityWall, fort, connections, lots } = district
    if (!scales.has(scale)) assert.deepEqual(district, settlementPlan(atlas, atlas.sites.find(s => s.id === site.id)))
    scales.add(scale)
    assert.equal(settlementEdge(district), edge)
    assert.ok(streets.length <= 2048)
    const sections = cityWall ? citySections(cityWall) : []
    const walls = sections.filter(w => !w.gate)
    const moat = fort && settlementMoat(fort, keep, cityWall)
    const reached = new Set([key(plaza)])
    for (const point of reached) {
      for (const { a, b } of streets) {
        if (key(a) === point) reached.add(key(b))
        if (key(b) === point) reached.add(key(a))
      }
    }
    for (const { a, b, radius } of streets) {
      assert.ok(reached.has(key(a)) && reached.has(key(b)))
      assert.ok(Math.hypot(a.x, a.y) <= edge + 1e-6 && Math.hypot(b.x, b.y) <= edge + 1e-6)
      assert.ok(distanceToSegmentSquared(keep, a, b) >= (43 + radius) ** 2)
      assert.ok(!crossesCityWall(walls, a, b, radius))
      assert.ok(!fort || !crossesCityWall(fort.walls, a, b, radius))
      assert.ok(!moat || !crossesWater(moat, a.x, a.y, b.x, b.y, radius))
    }
    if (cityWall) {
      materials.add(cityWall.material)
      assert.deepEqual(connections.map(c => c.gate), cityWall.gates)
      for (const gate of cityWall.gates) assert.ok(reached.has(key(sections[gate])))
    }
    for (const { approaches } of connections) {
      for (const p of approaches) {
        assert.ok(reached.has(key(p)))
        assert.ok(district.roads.some(({ a, b }) => [a, b].some(q => q.x - site.x === p.x && q.y - site.y === p.y)))
      }
    }
    for (const [i, lot] of lots.entries()) {
      const { x, y, radius, frontage, street } = lot
      assert.ok(!world.rockAt(x + site.x, y + site.y, radius))
      assert.ok(world.water.wetness(x + site.x, y + site.y, world.relief.elevation(x + site.x, y + site.y)) < -5)
      assert.ok(distanceToSegmentSquared(frontage, streets[street].a, streets[street].b) < 1e-8)
      assert.ok(!crossesCityWall(sections, lot, frontage, 8))
      assert.ok(!fort || !initialFortOverlap(fort, moat, lot, radius))
      for (const s of streets) assert.ok(distanceToSegmentSquared(lot, s.a, s.b) >= (radius + s.radius) ** 2)
      for (const [j, other] of lots.entries()) {
        if (i === j) continue
        assert.ok(Math.hypot(x - other.x, y - other.y) >= radius + other.radius + 14)
        assert.ok(distanceToSegmentSquared(other, lot, frontage) >= (other.radius + 8) ** 2)
      }
    }
    if (scale === 'citadel') {
      assert.ok(lots.length >= 79 && lots.filter(lot => lot.radius >= 30).length >= 10)
      assert.ok(lots.some(lot => lot.suburb) && lots.some(lot => !lot.suburb))
    }
  }
  assert.equal(scales.size, 6)
  assert.equal(materials.size, 2)
})

test('bridge towns connect occupied banks and cliff walls end in solid rock after reload', () => {
  const atlas = materializeWorld(structuredClone(atlasPlan(plan)))
  const bridge = world.sites.find(s => s.kind === 'City' && s.bank?.crossing)
  const cliff = world.sites.find(s => s.cliff)
  for (const site of [bridge, cliff]) {
    const level = worldDistrict(world, site)
    const campaign = { seed: world.seed, layout: 3, battle: site }
    const arena = recordBattleArena(campaign, level)
    const saved = restoreBattleArena(arena)
    assert.deepEqual(recordBattleArena(campaign, saved), arena)
    const copy = worldDistrict(atlas, atlas.sites.find(s => s.id === site.id))
    assert.deepEqual(copy.terrain.cells, saved.terrain.cells)
    if (site === bridge) {
      const { normal, offset } = site.bank
      const far = p => p.x * normal.x + p.y * normal.y > offset
      assert.ok([...saved.buildings, ...saved.towers].some(far))
      const decks = level.terrain.world.roads.filter(p => p.local && p.bridge)
      assert.equal(decks.length, 1)
      const deck = decks[0]
      assert.ok(!far({ x: deck.a.x - site.x, y: deck.a.y - site.y }))
      assert.ok(far({ x: deck.b.x - site.x, y: deck.b.y - site.y }))
      for (let i = 0; i <= 48; i++) {
        const x = deck.a.x + (deck.b.x - deck.a.x) * i / 48
        const y = deck.a.y + (deck.b.y - deck.a.y) * i / 48
        assert.ok(atlas.bridgeAt(x, y) > 0)
        assert.equal(obstruction(saved, x - site.x, y - site.y, 9), undefined)
      }
    } else {
      assert.equal(arena.version, 6)
      const sections = citySections(saved.cityWall)
      assert.ok(sections.some(w => w.gate))
      assert.ok(sections.every(w => w.y > -192))
      assert.ok(protectedBrush(saved, undefined, 0, 0, 4))
      for (let x = -144; x <= 144; x += 3) assert.equal(obstruction(saved, x, -192, 3), ground.mountain)
      const cells = saved.terrain.cells.map(c => c === ground.mountain ? ground.grass : c)
      const broken = { ...saved, terrain: { ...saved.terrain, cells } }
      assert.throws(() => restoreBattleArena(recordBattleArena(campaign, broken)), /unprotected cliff/)
    }
  }
})

test('grazing a cliff wall removes the entire ridge from warm and restored terrain', () => {
  const live = materializeWorld(plan)
  const castle = live.sites.find(s => s.id === 127536)
  const ridge = cliffRidge(live.ridges, castle)
  const edge = { spell: 'armageddon', front: true, x: ridge.x + ridge.radius + 22, y: ridge.y, radius: 55 }
  const behind = { ...edge, x: ridge.x, y: ridge.y - ridge.rise / projection }
  const [miss, scar] = surveyImpacts(live, undefined, [behind, edge])
  live.impacts.add(miss)
  assert.equal(cliffRidge(live.ridges, castle), ridge)
  assert.deepEqual(scar.destroyed, [castle.id])
  const walk = wizardGround(live)
  const x = ridge.x + 180, y = ridge.y
  assert.equal(walk(x, y), ground.mountain)
  live.impacts.add(scar)
  assert.equal(walk(x, y), ground.grass)
  const restored = materializeWorld({ ...plan, scars: JSON.parse(JSON.stringify([miss, scar])) })
  for (const terrain of [live, restored]) {
    assert.equal(cliffRidge(terrain.ridges, castle), undefined)
    assert.ok(terrain.impacts.lost.has(castle.id))
    assert.ok(!terrain.rockAt(x, y, 0))
    assert.ok(openCountryGround(terrain)(x, y, 4))
  }
})

function assertClosedRing(ring) {
  for (const [i, w] of ring.entries()) {
    const next = ring[(i + 1) % ring.length]
    const dx = w.straight ? w.vertical ? 0 : 18 : 12
    const dy = w.straight ? w.vertical ? 24 : 0 : w.vertical ? -12 : 12
    // Each end touches the following span, including both turns of the indentation.
    assert.ok([-1, 1].some(sign => crossesCityWall([next], w, {
      x: w.x + sign * dx, y: w.y + sign * dy,
    }, .01)))
  }
}

test('expanded Metropolises save varied street patrols and a clear ceremonial square for each faction’s colossus', () => {
  const region = materializeWorld(planWorld(42, 6))
  const cities = region.sites.filter(site => site.kind === 'Metropolis')
  assert.deepEqual(new Set(cities.map(site => site.race)), new Set(['humans', 'demons']))
  let largest = 0
  for (const site of cities) {
    const campaign = { seed: region.seed, layout: 6, battle: site }
    const arena = recordBattleArena(campaign, worldDistrict(region, site))
    const level = restoreBattleArena(arena)
    assert.deepEqual(recordBattleArena(campaign, level), arena)
    const { cityWall, fort, buildings, towers, guards, terrain } = level
    assert.equal(cityWall.columns + cityWall.rows, 100)
    largest = Math.max(largest, buildings.length + towers.length)
    const squares = terrain.streets.filter(s => squareKind(s) === 'sanctum')
    assert.equal(squares.length, 1)
    const [{ a, b, radius }] = squares
    const moat = settlementMoat(fort, buildings[fort.keep], cityWall)
    assert.ok(!crossesWater(moat, a.x, a.y, b.x, b.y, radius))
    assert.ok(!crossesCityWall(citySections(cityWall), a, b, radius))
    for (const [i, p] of [...buildings, ...towers].entries()) {
      assert.ok(distanceToSegmentSquared(p, a, b) >= (radius + siteSpec(level, i).radius) ** 2)
    }
    const routes = guards.filter(g => g.patrol && g.creature.id !== unit.legendary).map(g => g.patrol)
    assert.ok(routes.some(route => route.length === 2))
    assert.ok(routes.some(route => route.some(p => Math.hypot(p.x - route[0].x, p.y - route[0].y) > 120)))
    assert.ok(routes.some(route => route.length > 2 && new Set(route.map(p => [p.x, p.y].join())).size === route.length))
    const guardian = guards.find(g => g.creature.id === unit.legendary)
    assert.deepEqual(guardian.patrol, [a, b])
    assert.equal(guardian.x, (a.x + b.x) / 2)
    assert.equal(guardian.y, (a.y + b.y) / 2)
  }
  assert.ok(largest > 250 && largest <= 320)
})

test('a Metropolis saves closed, manned districts and only unlocks the district beyond each breach', () => {
  const site = world.sites.find(s => s.kind === 'Metropolis' && settlementPlan(world, s).fort.moat === 'tiered')
  const campaign = { seed: world.seed, layout: 3, battle: site }
  const fresh = worldDistrict(world, site)
  const arena = recordBattleArena(campaign, fresh)
  const level = restoreBattleArena(arena)
  assert.deepEqual(recordBattleArena(campaign, level), arena)
  const { cityWall: city, fort, guards, buildings, towers } = level
  assert.deepEqual(city, fresh.cityWall)
  const weapons = towers.map((_, i) => siteSpec(level, buildings.length + i))
  assert.ok(weapons.filter(s => s.bombard).length >= 6)
  assert.ok(weapons.filter(s => s.countsAs === 'watchtower').length >= 9)
  assert.equal(guards.filter(g => g.creature.id === unit.legendary && g.reserveFor === undefined).length, 1)
  const squares = level.terrain.streets.filter(s => squareKind(s))
  assert.deepEqual(new Set(squares.map(squareKind)), new Set(['parade', 'market', 'civic']))
  const inDistrict = (kind, zone) => squares.find(s => squareKind(s) === kind && districtAt(city, s.a.x, s.a.y) === zone)
  const parade = inDistrict('parade', north)
  const market = inDistrict('market', core)
  const civic = inDistrict('civic', south)
  assert.ok(inDistrict('market', north))
  assert.ok(fresh.terrain.world.ornaments.some(p => insideCity(city, p.x, p.y, 10)))
  for (const [i, cell] of fresh.terrain.cells.entries()) {
    if (cell !== ground.tree && cell !== ground.needle) continue
    const { x, y } = center(fresh, i)
    assert.equal(districtAt(city, x, y), outside, 'Wild groves must stay outside the walls')
  }
  const outposts = towers.filter((t, i) => weapons[i].bombard && districtAt(city, t.x, t.y) === outside && cityClearance(city, t.x, t.y) < -100)
  assert.ok(outposts.length >= 1)
  for (const post of outposts) {
    const distance = p => Math.hypot(p.x - post.x, p.y - post.y)
    assert.ok(towers.some((t, i) => weapons[i].countsAs === 'watchtower' && distance(t) < 135))
    assert.ok(guards.filter(g => g.reserveFor === undefined && distance(g) < 100).length >= 3)
  }
  for (const [square, zone] of [[market, core], [civic, south], [parade, north]]) {
    for (const p of [square.a, square.b]) assert.equal(districtAt(city, p.x, p.y), zone)
  }
  const stationed = guards.filter(g => !g.patrol && g.reserveFor === undefined
    && distanceToSegmentSquared(g, parade.a, parade.b) <= parade.radius ** 2)
  assert.ok(stationed.length >= 8)
  const stalls = fresh.terrain.world.props.flatMap(b => b.props).filter(p => p.kind === 'stall')
  assert.ok(stalls.some(p => distanceToSegmentSquared(p, market.a, market.b) <= (market.radius + 65) ** 2))
  const moat = settlementMoat(fort, buildings[fort.keep], city)
  assert.equal(moat.inner, undefined)
  const { outer, inner, bridges } = moat.belt
  const wet = (a, b) => crossesWater(moat, a.x, a.y, b.x, b.y, 4)
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const keep = buildings[fort.keep]
  assert.ok(Math.hypot(keep.x - city.center.x, keep.y - city.center.y) >= 100)
  const dry = worldPoint(keep, keep.x, keep.y - 156, cityGeometry)
  const water = worldPoint(keep, keep.x, keep.y - 108, cityGeometry)
  assert.ok(wet(water, water) && !wet(dry, dry))
  const walls = citySections(city)
  const middle = walls.filter(w => w.zones === (north | south))
  assert.ok(outer.length > 8)
  for (const w of middle) {
    if (w.straight) continue
    const dx = w.side === 'ne' || w.side === 'se' ? 23 : -23
    const dy = w.side === 'se' || w.side === 'sw' ? 23 : -23
    const bank = { x: w.x + dx, y: w.y + dy }
    assert.equal(wet(bank, bank), !w.gate)
  }
  for (const [i, p] of inner.entries()) {
    const bend = mid(p, outer[i])
    assert.ok(wet(bend, bend))
    assert.ok(wet(p, outer[i]))
  }
  assert.equal(bridges.length, 4)
  for (const [a, b, c, d] of bridges) {
    const start = mid(a, b), end = mid(c, d)
    assert.ok(!wet(start, end))
    assert.ok(wet(a, d))
  }
  const battle = createHorde(level, 1)
  battle.barriers.updateGates(true)
  let access = outside
  for (const zone of [north, south, core]) {
    const ring = walls.filter(w => w.zones === (zone | (zone >> 1)))
    assert.equal(ring.filter(w => w.gate).length, 4)
    assert.ok(ring.some(w => w.archer))
    assertClosedRing(ring)
    const gate = ring.find(w => w.gate)
    assert.equal(battle.snapshot().cityWall.access, access)
    battle.barriers.damage(fort.walls.length + 1 + gate.index, gate.maxHp, undefined, assert.fail)
    access |= zone
    assert.equal(battle.snapshot().cityWall.access, access)
    assert.equal(battle.snapshot().keepGate.breached, false)
  }
})

test('a fortified suburb shares the city objective but must be breached independently in either order', () => {
  for (const id of [185524, 242688, 83600]) {
    const site = world.sites.find(s => s.id === id)
    const campaign = { seed: world.seed, layout: 3, battle: site }
    const fresh = worldDistrict(world, site)
    const arena = recordBattleArena(campaign, fresh)
    const level = restoreBattleArena(arena)
    assert.deepEqual(level.cityWall, fresh.cityWall)
    assert.deepEqual(recordBattleArena(campaign, level), arena)
    const { cityWall: city, guards, buildings, towers } = level
    const { center } = city.outwork
    const local = p => districtAt(city, p.x, p.y) === outwork
    const weapons = towers.flatMap((p, i) => local(p) ? [siteSpec(level, buildings.length + i)] : [])
    assert.ok(weapons.some(t => t.bombard) && weapons.some(t => t.countsAs === 'watchtower'))
    assert.ok(guards.some(g => g.patrol && local(g) && g.patrol.every(local)))
    const walls = citySections(city)
    const ring = walls.filter(w => w.zones === (outside | outwork))
    assertClosedRing(ring)
    assert.ok(ring.some(w => w.archer))
    assert.ok(ring.filter(w => w.gate).length === city.outwork.gates.length)
    const entrance = walls[city.gates[0]]
    const gate = ring.find(w => w.gate)
    for (const first of [gate, entrance]) {
      const battle = createHorde(level, 1)
      battle.barriers.updateGates(true)
      const protectedYard = () => protectedBrush(level, battle.snapshot(), center.x, center.y, 3)
      assert.ok(protectedYard())
      const breach = w => battle.barriers.damage((level.fort ? level.fort.walls.length + 1 : 0) + w.index, w.maxHp, undefined, assert.fail)
      breach(first)
      assert.equal(battle.snapshot().cityWall.access, first.zones)
      assert.equal(battle.snapshot().cityWall.breached, first === entrance)
      assert.equal(protectedYard(), first === entrance)
      breach(first === gate ? entrance : gate)
      assert.equal(battle.snapshot().cityWall.access, gate.zones | entrance.zones)
      assert.ok(!protectedYard())
    }
    const targets = [...buildings, ...towers]
    assert.equal(isVictory({ guards: [], hp: targets.map(p => local(p) ? p.maxHp : 0) }), false)
  }
})

test('a split citadel keeps its irregular perimeter and protects each district until connected by breaches', () => {
  const site = world.sites.find(s => s.id === 367152)
  const campaign = { seed: world.seed, layout: 3, battle: site }
  const arena = recordBattleArena(campaign, worldDistrict(world, site))
  assert.equal(arena.version, 6)
  const level = restoreBattleArena(arena)
  assert.deepEqual(recordBattleArena(campaign, level), arena)
  const { cityWall: city, fort } = level
  assert.ok(city.ward.split && city.cuts.some(n => n < 0))
  const walls = citySections(city)
  const outer = walls.filter(w => w.zones & outside)
  assert.equal(new Set(outer.map(w => [w.straight, w.vertical].join())).size, 4)
  assertClosedRing(outer)
  for (const w of outer) assert.ok(Math.abs(cityClearance(city, w.x, w.y)) <= 5)
  const battle = createHorde(level, 1)
  const barriers = battle.barriers
  barriers.updateGates(true)
  function breach(zones) {
    const section = walls.find(w => w.zones === zones && w.gate)
    barriers.damage(fort.walls.length + 1 + section.index, 1e6, undefined, () => {})
  }
  function check(expected) {
    const frame = battle.snapshot()
    assert.equal(frame.cityWall.access, expected)
    for (const [zone, v] of [[north, -340], [south, 340], [core, 175]]) {
      const { x, y } = worldPoint(city.center, 0, v, cityGeometry)
      assert.equal(barriers.protectedArea(x, y, 3), !(zone & expected))
      assert.equal(protectedBrush(level, frame, x, y, 3), !(zone & expected))
    }
    assert.ok(barriers.protectedArea(0, 0, 3))
  }
  check(outside)
  breach(south | core)
  check(outside)
  breach(outside | north)
  check(outside | north)
  breach(north | south)
  check(outside | north | south | core)
  barriers.damage(fort.walls.length, 1e6, undefined, () => {})
  assert.equal(barriers.protectedArea(0, 0, 3), false)
})

test('a walled town keeps its defenses and market on reload across layout versions', () => {
  for (const layout of [7, 8]) {
    const region = materializeWorld(planWorld(417, layout))
    const town = region.sites.find(s => s.id === 123572)
    const level = worldDistrict(region, town)
    const sites = [...level.buildings, ...level.towers]
    const inside = sites.filter(p => insideCity(level.cityWall, p.x, p.y, 0))
    assert.equal(sites.length, 20)
    assert.equal(inside.length, layout === 7 ? 8 : 12)
    if (layout === 8) {
      const { bends } = settlementPlan(region, town)
      const towers = sites.filter((_, i) => siteSpec(level, i).art === 'watchtower')
      assert.equal(towers.length, 2)
      for (const p of towers) assert.ok(bends.some(b => Math.hypot(p.x - b.x, p.y - b.y) <= 100))
      const stalls = level.terrain.world.props.flatMap(b => b.props).filter(p => p.kind === 'stall')
      assert.ok(new Set(stalls.map(p => p.variant)).size > 1)
    }
    const arena = recordBattleArena({ seed: region.seed, layout, battle: town }, level)
    const restored = worldDistrict(region, town, false, { id: town.id, ...restoreBattleArena(arena) })
    assert.deepEqual(restored.terrain.world.props, level.terrain.world.props)
  }
})

test('street furniture leaves gates, plots, frontages, crossing lanes and recruit aisles clear after reload', () => {
  const district = cacheDistricts(world)
  for (const id of [175876, 127488, 195284]) {
    const site = world.sites.find(s => s.id === id)
    const level = worldDistrict(world, site)
    const { terrain, cityWall, guards, towers } = level
    const saved = recordBattleArena({ seed: world.seed, layout: 3, battle: site }, level)
    const restored = worldDistrict(world, site, false, { id, ...restoreBattleArena(saved) })
    assert.deepEqual(district(site).terrain.world.props, terrain.world.props)
    assert.deepEqual(restored.terrain.world.props, terrain.world.props)
    const { ornaments } = terrain.world
    assert.deepEqual(restored.terrain.world.ornaments, ornaments)
    assert.ok(ornaments.length)
    for (const { species, x, y } of ornaments) {
      assert.equal(species === 'sculpture', level.race === 'demons')
      assert.equal(obstruction(level, x, y, 10), undefined)
    }
    const props = terrain.world.props.flatMap(b => b.props)
    assert.ok(terrain.plots.length && props.some(p => p.kind === 'fence'))
    if (cityWall) {
      for (const kind of streetProps) assert.ok(props.some(p => p.kind === kind), kind)
      for (const gate of citySections(cityWall).filter(w => w.gate)) {
        assert.ok(props.some(p => p.kind === 'lamp' && Math.hypot(p.x - gate.x, p.y - gate.y) <= 65))
      }
    }
    for (const p of props) {
      const r = propRadius[p.kind]
      assert.equal(obstruction(level, p.x, p.y, r), undefined)
      const { paths, roads } = terrain.world
      assert.ok(segmentDepth(site.x + p.x, site.y + p.y, [...paths, ...roads]) <= -r - 5)
      for (const plot of terrain.plots) {
        assert.ok(Math.abs(plot.x - p.x) >= plot.width / 2 + r || Math.abs(plot.y - p.y) >= plot.height / 2 + r)
      }
      for (const guard of guards) {
        if (guard.reserveFor === undefined) continue
        const size = guard.creature.body.radius
        const door = producerDoor(level, guard.reserveFor, size)
        assert.ok(distanceToSegmentSquared(p, door, guard) >= (r + size) ** 2)
      }
    }
  }
})

test('atlas and battle replace regional centers with the recorded street network at the saved cut', () => {
  const site = world.sites.find(s => s.id === 175876)
  const level = worldDistrict(world, site)
  const saved = recordBattleArena({ seed: world.seed, layout: 3, battle: site }, level)
  const original = restoreBattleArena(saved)
  const street = { a: { x: -120, y: 40 }, b: { x: 120, y: 40 }, kind: 'main', surface: 'paving', radius: 13 }
  const recorded = { ...original, id: site.id, terrain: { ...original.terrain, streets: [street], paths: [] } }
  const atlas = materializeWorld(structuredClone({ ...atlasPlan(plan), recorded }))
  const district = cacheDistricts(atlas)(site).terrain.world
  const battle = worldDistrict(world, site, true, recorded).terrain.world
  const x = site.x, y = site.y + 40
  for (const [source, crop, roads] of [[atlas, district, undefined], [world, battle, battle.roads]]) {
    const network = districtRoads(source, [crop], x - 100, y * projection - 100, 200, 200, roads)
    assert.equal(network.roadAt(x, y), street.radius)
    assert.ok(network.roadAt(x, site.y) < -20)
    const pieces = network.findRoad(x, y).filter(p => p.street)
    assert.equal(pieces.length, 1)
    assert.equal(pieces[0].surface, 'paving')
    assert.deepEqual(pieces[0].a, { x: x - 120, y })
    for (const { a, b } of crop.roads) {
      assert.ok(distanceToSegmentSquared(site, a, b) >= (settlementEdge(recorded) - 1e-6) ** 2)
    }
  }
})

test('a clipped paved approach keeps the regional strip in either direction through a local bend point', () => {
  const x = 1200, y = 50
  const origin = { x, y }, edge = 50
  const point = dx => ({ x: x + dx, y })
  const lane = (a, b) => ({ a: { x: a, y: 0 }, b: { x: b, y: 0 }, radius: 13, surface: 'paving', kind: 'main' })
  const local = { id: 1, origin, edge, streets: [lane(0, 25), lane(25, edge)], footpaths: { doors: [] } }
  for (const [a, b] of [[point(0), point(90)], [point(90), point(0)]]) {
    const road = { a, b, offset: 77, radius: 13, surface: 'paving', bridge: false }
    const source = worldSurface(plan.seed, [road], [], plan.drainage, [])
    const network = districtRoads(source, [], x, 0, 128, 128, undefined, [local])
    const paint = (x, y, pieces) => roadColor(x, y, y * projection, 1, pieces, -Infinity, 0, 0, () => 0)
    for (let i = x + 1; i < x + 70; i++) {
      for (let j = y - 10; j <= y + 10; j++) {
        assert.equal(paint(i, j, network.findRoad(i, j)), paint(i, j, [road]))
      }
    }
  }
})

test('westbound bridge crops keep the entire deck in plank order', t => {
  const span = Array.from({ length: 60 }, (_, i) => ({ x: 1100 - 36 * i, y: 24 }))
  const pieces = span.slice(1).map((b, i) => ({ a: span[i], b, radius: 19, surface: 'gravel', bridge: true }))
  const source = worldSurface(plan.seed, pieces, [], plan.drainage, [])
  const local = { id: 1, origin: { x: 0, y: 256 }, edge: 80, streets: [], footpaths: { doors: [] } }
  for (const left of [-600, 0, 400]) {
    const network = districtRoads(source, [], left, 0, 128, 128, undefined, [local])
    assert.deepEqual(network.bridges, [span])
  }
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  t.after(() => { globalThis.OffscreenCanvas = previous })
  for (const step of [1, .25]) {
    const paint = (left, width) => {
      const { ctx } = pixels(width, 128)
      paintWorldBridges(() => ctx, [span], left, -12, width, 128, step)
      return ctx
    }
    const deck = paint(0, 256).getImageData(128, 0, 128, 128).data
    assert.ok(deck.some(value => value))
    assert.deepEqual(paint(128 * step, 128).getImageData(0, 0, 128, 128).data, deck)
  }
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

function finishRoute(search) {
  let path = search.next()
  while (!path.done) path = search.next()
  return path.value
}

test('the wizard lesson frames a reachable midpoint between the starting wizard and the western village', () => {
  const village = plan.sites.find(site => site.col === -1 && site.row === 0)
  for (const [width, height] of [[390, 844], [844, 390], [2000, 1154]]) {
    const start = openingWizard(width, height, worldVersion)
    const route = finishRoute(wizardLessonRoute(world, undefined, start, start))
    const target = route.at(-1)
    assert.deepEqual(target, { x: (village.x + start.x) / 2, y: village.y - 282 })
    const midway = route[Math.floor((route.length - 1) / 2)]
    assert.deepEqual(finishRoute(wizardLessonRoute(world, undefined, midway, start)).at(-1), target)
    const view = wizardLessonView(start, target, village, width, height)
    const screen = districtView(target, view, width, height)
    const drop = { x: view.x + screen.cx - screen.w / 2, y: (view.y + screen.cy - screen.h / 2) / projection }
    assert.ok(Math.hypot(drop.x - target.x, drop.y - target.y) < 1e-8)
    for (const p of [start, target, village]) {
      assert.ok((Math.abs(p.x - view.x) + wizardTargetRadius) * view.zoom < width / 2)
      assert.ok((Math.abs(p.y * projection - view.y) + 80) * view.zoom < height / 2)
    }
    assert.deepEqual(finishRoute(wizardRoute(world, undefined, start, target)).at(-1), target)
  }
})

test('the wizard walks around the opening trees and stops outside a distant citadel', () => {
  const walk = to => finishRoute(wizardRoute(world, undefined, wizardStart, to))
  const field = approachGround(world, plan.capital, worldDistrict(world, plan.capital))
  const clearing = { x: 180, y: 0 }
  let from = wizardStart
  for (const to of walk(clearing)) {
    const dx = to.x - from.x, dy = to.y - from.y
    const steps = Math.ceil(Math.hypot(dx, dy))
    for (let i = 0; i < steps; i++) {
      assert.equal(obstruction(field, from.x + dx * i / steps, from.y + dy * i / steps, .01), undefined)
    }
    from = to
  }
  assert.deepEqual(from, clearing)
  const citadel = plan.sites.find(s => s.id === 175876)
  const landing = walk(citadel).at(-1)
  assert.ok(landing && inWizardRange(landing, citadel))
  const { cityWall } = worldDistrict(world, citadel)
  assert.equal(cityClearance(cityWall, landing.x - citadel.x, landing.y - citadel.y) < -tile, true)
  assert.deepEqual(walk({ x: world.relief.grid.left, y: world.relief.grid.top }), [])
})

test('queued wizard stops follow reachable landings in order and survive invalid drops', async () => {
  const walk = async (from, to) => finishRoute(wizardRoute(world, undefined, from, to))
  const notices = []
  let point = wizardStart
  const outcomes = []
  const trip = createWizardJourney(() => point, walk, () => {}, message => notices.push(message), outcome => outcomes.push(outcome))
  const citadel = plan.sites.find(s => s.id === 175876)
  const clearing = { x: 180, y: 0 }
  const first = await walk(point, citadel)
  const second = await walk(first.at(-1), clearing)
  await Promise.all([trip.replace(citadel), trip.append(clearing)])
  assert.deepEqual(trip.path.toReversed(), [...first, ...second])
  const outside = { x: world.relief.grid.left, y: world.relief.grid.top }
  await trip.append(outside)
  await trip.replace(outside)
  assert.equal(notices.length, 2)
  const arrivals = []
  while (trip.walking) {
    point = trip.path.at(-1)
    if (trip.reachVertex()) arrivals.push(point)
  }
  assert.deepEqual(arrivals, [first.at(-1), clearing])
  assert.equal(trip.goal, undefined)
  assert.deepEqual(outcomes, ['accepted', 'added', 'unreachable', 'unreachable', 'reached', 'reached'])
})

test('wizard orders count pending stops, discard superseded searches and clear on defeat', async () => {
  const notices = []
  const walk = async (from, to) => finishRoute(wizardRoute(world, undefined, from, to))
  const outcomes = []
  const trip = createWizardJourney(() => wizardStart, walk, () => {}, message => notices.push(message), outcome => outcomes.push(outcome))
  const clearing = { x: 180, y: 0 }
  await Promise.all(Array.from({ length: 33 }, (_, i) => trip.append(i % 2 ? wizardStart : clearing)))
  assert.equal(trip.stops.length, 32)
  assert.equal(notices.length, 1)
  await Promise.all([trip.replace(wizardStart), trip.append(wizardStart), trip.replace(clearing)])
  assert.deepEqual(trip.stops, [clearing])
  const pending = trip.append(wizardStart)
  trip.clear()
  await pending
  trip.clear()
  assert.deepEqual(outcomes, ['limit', ...Array(32).fill('added'), 'replaced', 'cancelled'])
  assert.equal(trip.walking, false)
  assert.equal(trip.goal, undefined)
})

test('both wizard starts share one screened glade without moving the surrounding forest', () => {
  const inGlade = t => distanceToSegmentSquared(t, wizardStart, compactWizardStart) < 54 ** 2
  for (const seed of [0, plan.seed, 0xffffffff]) {
    const trees = farmTrees(seed, worldVersion)
    assert.ok(!trees.some(inGlade))
    assert.ok(farmTrees(seed, 29).some(inGlade))
    const outside = t => t.x < -306 || t.x > -30 || t.y < -342 || t.y > -114
    assert.deepEqual(trees.filter(outside), farmTrees(seed, 24).filter(outside))
    for (const width of [1440, 390]) {
      const start = openingWizard(width, 900, worldVersion)
      for (const x of [-54, 0, 54]) {
        assert.ok(trees.some(t => distanceToSegmentSquared(t, start, { x, y: 0 }) <= 14 ** 2))
      }
      for (const version of [24, 25, 26]) {
        const old = openingWizard(width, 900, version)
        assert.ok(farmTrees(seed, version).every(t => Math.hypot(t.x - old.x, t.y - old.y) > 16))
      }
    }
  }
})

test('the opening forest mixes young trees and mature stands across zoom levels', () => {
  const sample = spacing => worldTrees(world, -1100, -1100, 1100, 1100, [], () => -Infinity, spacing, worldVersion)
  const trees = sample(groveSpacing)
  assert.ok(trees.some(t => t.growth >= 3 && Math.hypot(t.x, t.y) < 820))
  assert.ok(trees.some(t => !t.growth && !t.pine && Math.hypot(t.x, t.y) > 880))
  for (const root of sample(4 * groveSpacing)) {
    assert.deepEqual(trees.find(t => t.x === root.x && t.y === root.y), root)
  }
})

test('the opening clearing matches the planned world and leaves the winding western approach open', () => {
  const level = worldDistrict(world, plan.capital)
  const { trail, world: district } = level.terrain
  const approach = world.roads.find(road => road.a.id === plan.capital.id)
  assert.deepEqual(district.roads, approach.pieces.slice(0, district.roads.length))
  assert.deepEqual(new Set(world.roads.map(road => road.pieces[0].surface)), new Set(['trail', 'dirt', 'gravel', 'paving']))
  assert.ok(trail.some(p => p.y > 30) && trail.some(p => p.y < -10))
  const field = approachGround(world, plan.capital, level)
  for (const { x, y } of trail) {
    assert.ok(world.roadAt(x, y) > 10)
    assert.equal(obstruction(field, x, y, trailWidth), undefined)
  }
  const trees = worldTrees(world, -384, -264, 384, 264, [], () => -Infinity, groveSpacing, level.version)
  assert.ok(trees.length > 100)
  assert.equal(trees.length, level.terrain.cells.filter(cell => cell === ground.tree).length)
  assert.ok(trees.some(({ x, y }) => y < 0 && Math.abs(x) < 3 * tile))
  assert.ok(trees.some(({ x, y }) => y < 0 && Math.abs(x + y) < 3 * tile))
  for (const { x, y } of trees) {
    assert.equal(obstruction(level, x, y, 4), ground.tree)
    assert.ok(world.roadAt(x, y) < -12)
  }
  for (let x = -375; x <= 180; x += tile) assert.equal(obstruction(level, x, 0, 4), undefined)
})

for (const version of [21, 22]) {
  test(`a saved version ${version} raid keeps its grove beyond the checkpoint edge`, () => {
    const level = firstBattle(plan.seed, 3)
    const trees = farmTrees(plan.seed, version)
    const cells = level.terrain.cells.map(() => ground.grass)
    for (const { x, y } of trees) {
      if (Math.abs(x) < level.width / 2 && Math.abs(y) < level.height / 2) cells[cellAt(level, x, y)] = ground.tree
    }
    const saved = { ...level, id: 0, version, terrain: { ...level.terrain, cells } }
    const crop = worldDistrict(world, plan.capital, true, saved).terrain.world.grove
    const painted = worldTrees(world, -528, -456, 528, 456, [], () => -Infinity, groveSpacing, worldVersion, crop)
    assert.deepEqual(painted.filter(t => t.clearing).map(t => t.base), trees.map(({ x, y }) => ({ x, y, size: tile })))
    const field = approachGround(world, plan.capital, saved, saved)
    for (let y = -390; y < 0; y += tile) assert.equal(obstruction(field, version === 22 ? -y : 0, y, 4), undefined)
  })
}

function patrolLegs(home) {
  const { patrol } = home
  return [[home, patrol[0]], ...patrol.map((p, i) => [p, patrol[(i + 1) % patrol.length]])]
}

test('generated districts leave dry objectives, clear gates and recruit exits, and early damage counters', () => {
  const starters = ['humans', 'demons'].map(race => unitFor(race, unit.worker))
  const footprint = Math.max(...starters.map(({ body }) => body.radius))
  for (const candidate of [world, materializeWorld(planWorld(0, 3)), materializeWorld(planWorld(0xffffffff, 3))]) {
    const rated = candidate.sites.map(site => ({ ...site, ...districtOverview(candidate, site) }))
    const sites = candidate === world ? rated : rated.filter(site => site.difficulty <= 5 || site.id === 71008)
    assert.deepEqual([...new Set(sites.filter(site => site.difficulty <= 5).map(site => site.difficulty))].sort(), [1, 2, 3, 4, 5])
    for (const site of sites) {
      const level = worldDistrict(candidate, site)
      const { fort, buildings, towers, guards } = level
      const label = `seed ${candidate.seed}, ${site.name}`
      assert.equal(guards.filter(g => g.creature.id === unit.legendary).length, Number(site.kind === 'Metropolis'), label)
      if (site.id) {
        const [low, high] = { farm: [1, 4], village: [5, 15], town: [15, 35], city: [35, 80], citadel: [80, 110], metropolis: [210, 250] }[site.footprint.scale]
        const count = buildings.length + towers.length
        assert.ok(count <= high, label)
        if (count < low) assert.equal(count, settlementPlan(candidate, site).lots.length + 1, label)
        const keep = site.kind === 'Metropolis' ? settlementPlan(candidate, site).keep : { x: 0, y: 0 }
        assert.equal(buildings[0].x, keep.x)
        assert.equal(buildings[0].y, keep.y)
      }
      assert.ok(site.footprint.radius + 48 <= Math.min(level.width, level.height) / 2, label)
      assert.deepEqual(level.terrain.world.origin, { x: site.x, y: site.y })
      for (const [i, building] of [...buildings, ...towers].entries()) {
        const spec = siteSpec(level, i)
        assert.equal(obstruction(level, building.x, building.y, spec.radius), undefined, label)
        if (spec.support) assert.ok(hasSupportTarget(level, building, spec), label)
        if (spec.plot) assert.ok(level.terrain.plots.length, label)
        if (site.difficulty <= 5) {
          const material = materialFor(siteMaterial(level, i))
          for (const { powers } of starters) assert.ok(resolveDamage(powers[0], { material, armor: spec.armor }) > 0, label)
        }
      }

      const moat = fort && settlementMoat(fort, buildings[fort.keep], level.cityWall)
      if (fort) {
        const keep = buildings[fort.keep]
        const { extent, outerBank } = fortGeometry(fort)
        for (let y = keep.y + extent / 2; y <= keep.y + (moat ? outerBank : extent) + footprint; y += 1) {
          const point = { x: fort.gate.x, y }
          assert.equal(obstruction(level, point.x, point.y, footprint), undefined, label)
          assert.ok(!initialFortOverlap(fort, moat, point, footprint), label)
        }
      }

      const sections = level.cityWall ? citySections(level.cityWall) : []
      if (site.id && site.difficulty <= 6) {
        const original = worldDistrict(candidate, site, false)
        assert.deepEqual(guards.map(g => g.creature), original.guards.map(g => g.creature), label)
      }
      for (const [index, home] of guards.entries()) {
        const { x, y, creature, reserveFor, patrol } = home
        const size = creature.body.radius
        assert.equal(home.tuning, undefined)
        assert.deepEqual(creature.body, unitFor(level.race, creature.id).body)
        assert.deepEqual(creature.powers, unitFor(level.race, creature.id).powers)
        assert.ok(!crossesCityWall(sections, home, home, size), label)
        assert.ok(!fort || !initialFortOverlap(fort, moat, home, size), label)
        for (const other of guards.slice(0, index)) {
          assert.ok(Math.hypot(x - other.x, y - other.y) >= size + other.creature.body.radius, label)
        }
        if (patrol) {
          assert.equal(reserveFor, undefined, label)
          for (const [a, b] of patrolLegs(home)) {
            if (patrol.length === 2) assert.ok(Math.hypot(b.x - x, b.y - y) <= creature.behavior.leash, label)
            assert.ok(level.terrain.streets.some(s => {
              const width = squareKind(s) ? s.radius - size : 0
              return [a, b].every(p => distanceToSegmentSquared(p, s.a, s.b) <= width ** 2 + 1e-8)
            }), label)
            assert.ok(!crossesCityWall(sections, a, b, size), label)
            assert.ok(!moat || !crossesWater(moat, a.x, a.y, b.x, b.y, size), label)
          }
        }
        assert.equal(obstruction(level, x, y, creature.body.radius), undefined, label)
        if (reserveFor !== undefined) {
          const door = producerDoor(level, reserveFor, size)
          for (const g of guards) {
            if (g.reserveFor !== undefined) continue
            const gap = size + g.creature.body.radius
            assert.ok(distanceToSegmentSquared(g, door, home) >= gap ** 2, label)
            if (g.patrol) {
              for (const [a, b] of patrolLegs(g)) assert.ok(distanceToSegmentSquared(door, a, b) >= gap ** 2, label)
            }
          }
          assert.equal(obstruction(level, door.x, door.y, size), undefined, label)
          assert.ok(!fort || !initialFortOverlap(fort, moat, door, size), label)
        }
        if (site.difficulty <= 5) {
          for (const { powers } of starters) assert.ok(resolveDamage(powers[0], creature.body.armor) > 0, label)
        }
      }
    }
  }
})

test('the city and moated citadel shelter their built-up streets behind gates on both axes', () => {
  for (const [id, minimum] of [[157340, 35], [175876, 80]]) {
    const level = worldDistrict(world, world.sites.find(s => s.id === id))
    const { cityWall, buildings, towers } = level
    if (id === 175876) assert.equal(level.fort.moat, 'full')
    const gates = citySections(cityWall).filter(s => s.gate)
    assert.equal(new Set(gates.map(g => g.vertical)).size, 2)
    const structures = [...buildings, ...towers]
    const inside = structures.filter(p => insideCity(cityWall, p.x, p.y, 0))
    assert.ok(structures.length >= minimum)
    assert.ok(inside.length >= structures.length * 2 / 3)
    assert.ok(inside.length < structures.length)
  }
})

test('occupied parcels have clear attack space and remain individual objectives after reload', () => {
  const scales = ['farm', 'village', 'town', 'city', 'citadel']
  const sample = scales.map(scale => world.sites.find(s => s.id && s.footprint.scale === scale))
  const constrained = [[0, 637160, 81], [8, 170880, 110]].map(([seed, id, count]) => {
    const candidate = materializeWorld(planWorld(seed, 3))
    return { candidate, sites: [candidate.sites.find(s => s.id === id)], count }
  })
  for (const { candidate, sites, count } of [{ candidate: world, sites: sample }, ...constrained]) {
    for (const site of sites) {
      const plan = settlementPlan(candidate, site)
      const level = worldDistrict(candidate, site)
      const campaign = { seed: candidate.seed, layout: 3, battle: site }
      const arena = recordBattleArena(campaign, level)
      const restored = restoreBattleArena(arena)
      assert.deepEqual(recordBattleArena(campaign, restored), arena)
      assert.deepEqual(restored.terrain.streets, plan.streets)
      assert.deepEqual(restored.cityWall, plan.cityWall)
      const structures = [...restored.buildings, ...restored.towers]
      if (count) {
        assert.equal(structures.length, count)
        assert.ok(structures.filter(t => insideCity(level.cityWall, t.x, t.y, 0)).length > count / 2)
      }
      const frame = createHorde(restored, 1).snapshot()
      assert.deepEqual(frame.hp, structures.map(t => t.maxHp))
      const lots = new Set(plan.lots)
      for (const [i, building] of structures.entries()) {
        if (!i) continue
        const lot = plan.lots.find(p => p.x === building.x && p.y === building.y)
        assert.ok(lots.delete(lot), 'Every outlying structure occupies a different parcel')
        const size = siteSpec(restored, i).radius
        assert.ok(size <= lot.radius)
        const dx = lot.frontage.x - lot.x, dy = lot.frontage.y - lot.y
        const length = Math.hypot(dx, dy)
        for (let d = size + 5; d <= length; d += 4) {
          assert.equal(obstruction(restored, lot.x + d * dx / length, lot.y + d * dy / length, 4.5), undefined)
        }
        const spec = siteSpec(restored, i)
        if (spec.civilian || ['hut', 'manor', 'abbey', 'mill', 'house'].includes(spec.art)) {
          assert.equal(building.garrison, undefined)
          assert.equal(spec.recruit, undefined)
          assert.equal(spec.tactic, undefined)
          assert.equal(isVictory({ guards: [], hp: frame.hp.map((hp, k) => k === i ? hp : 0) }), false)
        }
      }
      if (site.kind === 'Citadel') {
        assert.ok(structures.filter(t => !t.garrison).length > structures.length / 2)
        assert.ok(structures.some(t => cityClearance(level.cityWall, t.x, t.y) < 0))
      }
    }
  }
})

function checkOverlap(field, arena, dx, dy) {
  const within = (bounds, x, y) => Math.abs(x) <= bounds.width / 2 && Math.abs(y) <= bounds.height / 2
  for (const [i, cell] of arena.terrain.cells.entries()) {
    const { x, y } = center(arena, i)
    if (!within(field, x + dx, y + dy)) continue
    assert.equal(field.terrain.cells[cellAt(field, x + dx, y + dy)], cell, `ground at ${x}, ${y}`)
  }
  for (const key of ['trail', 'paths']) {
    const expected = arena.terrain[key].filter(p => within(arena, p.x, p.y))
      .map(p => ({ x: p.x + dx, y: p.y + dy })).filter(p => within(field, p.x, p.y))
    const actual = field.terrain[key].filter(p => within(field, p.x, p.y) && within(arena, p.x - dx, p.y - dy))
    const order = (a, b) => a.x - b.x || a.y - b.y
    assert.deepEqual(actual.sort(order), expected.sort(order), key)
  }
}

test('a restored pre-street fort owns its original terrain in adjacent arenas, approaches and brush probes', () => {
  const site = world.sites.find(s => s.id === 161824)
  const neighbor = world.sites.find(s => s.id === 157308)
  const campaign = { seed: world.seed, layout: 3, battle: site }
  const arena = generateLevel(site.seed, 10, site)
  // The saved crop owns both an interior tree and one touching its western edge.
  arena.terrain.cells[cellAt(arena, -402, -450)] = ground.needle
  arena.terrain.cells[cellAt(arena, -546, -390)] = ground.needle
  const checkpoint = recordBattleArena(campaign, arena)
  assert.equal(checkpoint.version, 2)
  const recorded = { id: site.id, ...restoreBattleArena(checkpoint) }
  const dx = site.x - neighbor.x, dy = site.y - neighbor.y
  const level = worldDistrict(world, neighbor, true, recorded)
  const field = approachGround(world, neighbor, level, recorded)
  checkOverlap(level, recorded, dx, dy)
  checkOverlap(field, recorded, dx, dy)
  const open = openCountryGround(world, recorded)
  for (const [x, y, expected] of [[-534, -486, true], [-402, -450, false], [-552, -390, false], [-552, -18, true]]) {
    assert.equal(open(site.x + x, site.y + y, 4), expected)
    assert.equal(!obstruction(field, x + dx, y + dy, 4), expected)
  }
  const keep = recorded.buildings[recorded.fort.keep]
  assert.equal(open(site.x + keep.x + 144, site.y + keep.y, 4), false)
  assert.ok(obstruction(field, dx + keep.x + 144, dy + keep.y, 4))
  const atlas = cacheDistricts(materializeWorld(structuredClone({ ...atlasPlan(plan), recorded })))
  assert.deepEqual(recordBattleArena(campaign, atlas(site)), checkpoint)
  checkOverlap(atlas(neighbor), recorded, dx, dy)
})

test('a legacy village overlapping a city leaves its new buildings, guard posts and producer exits clear', () => {
  const village = world.sites.find(s => s.id === 380992)
  const city = world.sites.find(s => s.id === 380984)
  const checkpoint = recordBattleArena({ seed: world.seed, layout: 3, battle: village },
    generateLevel(village.seed, 41, village))
  const recorded = { id: village.id, ...restoreBattleArena(checkpoint) }
  const level = worldDistrict(world, city, true, recorded)
  checkOverlap(level, recorded, village.x - city.x, village.y - city.y)
  for (const [i, p] of [...level.buildings, ...level.towers].entries()) {
    assert.equal(obstruction(level, p.x, p.y, siteSpec(level, i).radius), undefined)
  }
  assert.ok(level.guards.some(g => g.reserveFor !== undefined))
  for (const g of level.guards) {
    const size = g.creature.body.radius
    assert.equal(obstruction(level, g.x, g.y, size), undefined)
    if (g.reserveFor === undefined) continue
    const door = producerDoor(level, g.reserveFor, size)
    assert.equal(obstruction(level, door.x, door.y, size), undefined)
  }
})

test('a pre-street checkpoint keeps the paved approach and complete bridge crossing its corner', () => {
  const road = world.roads.find(r => r.a.id === 231664 && r.b.id === 231672)
  const site = road.a
  const level = generateLevel(site.seed, 39, site)
  const trail = roadSamples(site, level, road.pieces)
  const checkpoint = recordBattleArena({ seed: world.seed, layout: 3, battle: site },
    { ...level, version: 18, terrain: { ...level.terrain, trail, paths: [{ x: 0, y: 90 }] } })
  const recorded = { id: site.id, ...restoreBattleArena(checkpoint) }
  const crop = worldDistrict(world, site, true, recorded).terrain.world
  const approach = road.pieces[22]
  const deck = road.pieces.filter(p => p.bridge)
  assert.equal(approach.surface, 'paving')
  assert.ok(deck[0].a.y < site.y + level.height / 2 && deck.at(-1).b.y > site.y + level.height / 2)
  for (const roads of [undefined, crop.roads]) {
    const surface = districtRoads(world, [crop], site.x - 640, site.y * projection, 640, 320, roads)
    assert.deepEqual(surface.findRoad(approach.a.x, approach.a.y).find(p => p.a === approach.a), approach)
    assert.deepEqual(surface.bridges.find(span => span[0] === deck[0].a), [deck[0].a, ...deck.map(p => p.b)])
    assert.ok(surface.footpath(site.x, site.y + 90) > 0)
  }
})

function westernCheckpoint(site, version) {
  const level = site.id ? generateLevel(site.seed, 2, site) : firstBattle(plan.seed, 3)
  const trail = roadSamples(site, level, [{ a: { x: 0, y: 48 }, b: { x: site.id ? -1152 : -576, y: 48 } }])
  const cells = site.id ? level.terrain.cells : level.terrain.cells.map(() => ground.grass)
  // The village's single northern pine shares a patch with two rows beyond the saved edge.
  if (site.id && version === 16) cells[cellAt(level, 210, -246)] = ground.tree
  if (!site.id) {
    for (const { x, y } of farmTrees(plan.seed, version)) cells[cellAt(level, x, y)] = ground.tree
  }
  const checkpoint = recordBattleArena({ seed: world.seed, layout: 3, battle: site },
    { ...level, version, terrain: { ...level.terrain, cells, trail } })
  return { id: site.id, ...restoreBattleArena(checkpoint) }
}

for (const site of [plan.capital, plan.roads[0].b]) {
  test('versions 16 and 17 keep the western approach through the ' + site.kind + ' crop', () => {
    const neighbor = site.id ? plan.capital : plan.roads[0].b
    const edge = site.id ? -768 : -384
    const previous = globalThis.OffscreenCanvas
    globalThis.OffscreenCanvas = Canvas
    try {
      for (const version of [16, 17]) {
        const recorded = westernCheckpoint(site, version)
        const planned = worldDistrict(world, site, true, recorded)
        const crop = planned.terrain.world
        // restoreBattle attaches the lightweight opening world before the planner starts.
        const battle = site.id ? planned : { ...recorded, terrain: { ...recorded.terrain, world: firstBattle(plan.seed, 3).terrain.world } }
        const { cx, cy } = groundCenter(battle)
        const { canvas, landmarks } = worldBattleGround(battle)
        const ctx = canvas.getContext('2d')
        const { tile } = atlasPainter(recorded)
        const open = openCountryGround(world, recorded)
        if (site.id) {
          const rootAt = (x, y) => landmarks.find(t => t.x === x - site.x
            && t.y === y * projection - Math.round(site.y * projection))
          assert.equal(rootAt(-762, -42), undefined)
          assert.ok(!tile(-778, Math.round(-42 * projection) - 16, 32, 1).depth?.includes(16 * depthScale))
          assert.ok(open(-762, -42, 4))
          if (version === 16) {
            assert.equal(rootAt(-942, -198).growth, 0)
            assert.equal(rootAt(-868, -222).growth, 4)
          }
        } else {
          const inside = landmarks.filter(t => Math.abs(t.x) < 384 && Math.abs(t.y) < 264 * projection)
          assert.equal(inside.length, 14)
          const outside = farmTrees(plan.seed, worldVersion).find(t => t.x > 384)
          assert.ok(landmarks.some(t => t.x === outside.x && t.y === outside.y * projection))
          // Even this small crown crosses the seam at drawing, native and inspection scales.
          const root = inside.find(t => t.x === -258)
          for (const step of [2 ** atlasTileLevel(.224), 1, .25]) {
            const size = atlasTileSize * step
            const top = Math.floor(root.y / size) * size
            for (const left of [-256 - size, -256]) {
              const { depth } = tile(left, top, atlasTileSize, step)
              assert.ok(depth.includes((root.y - top) * depthScale))
            }
          }
        }
        const y = Math.round(48 * projection)
        // Compare ground under the crowns. The battle draws its trees in a separate pass.
        const groundOnly = paintWorldAtlas({ ...atlasPlan(plan), recorded }, ctx.createImageData(canopyWidth, landscapeHeight))
        const atlas = groundOnly.tile(edge - 48, y - 48, 96, 1).canvas.getContext('2d')
        const strip = (ctx, x, y) => ctx.getImageData(x - 36, y, 72, 1).data
        const painted = strip(ctx, cx + edge - site.x, cy + y - Math.round(site.y * projection))
        assert.deepEqual(painted, strip(atlas, 48 + worldTileApron, 48 + worldTileApron))
        const route = atlasNetworks({ ...world, recorded })(site)
        const lines = regionalLines(plan.roads[0].points, [route.footpaths.bounds])
        assert.equal(lines.length, 1)
        const line = site.id ? lines[0].toReversed() : lines[0]
        assert.deepEqual(line[0], { x: edge, y: 48 })
        if (!site.id) assert.deepEqual(line[1], { x: -576, y: 48 })
        const adjacent = worldDistrict(world, neighbor, true, recorded)
        const networks = [
          districtRoads(world, [crop], -1152, -128, 1152, 256, crop.roads),
          districtRoads(world, [crop, adjacent.terrain.world], -1152, -128, 1152, 256, undefined),
          districtRoads(world, [], -1152, -128, 1152, 256, undefined, [route]),
        ]
        if (neighbor.id) {
          const other = adjacent.terrain.world
          networks.push(districtRoads(world, [other], -1152, -128, 1152, 256, other.roads))
        }
        const points = [{ x: site.x, y: 48 }, ...line.slice(0, 5)]
        const samples = roadSamples(plan.capital, { width: 2304, height: 528 },
          points.slice(1).map((b, i) => ({ a: points[i], b })))
        const stale = plan.roads[0].points.find(p => p.x === (site.id ? -756 : -396))
        for (const network of networks) {
          for (const { x, y } of samples) assert.ok(network.roadAt(x, y) > 10)
          assert.ok(network.roadAt(stale.x, stale.y) < -20)
        }
        for (const [origin, level] of [[site, battle], [neighbor, adjacent]]) {
          const field = approachGround(world, origin, level, recorded)
          const distance = trailDistances(field)
          if (site.id && version === 16) {
            // Saved root, exterior, straddling footprint and neighboring modern stand.
            for (const [x, y, kind] of [[-942, -198, ground.tree], [-918, -222], [-918, -216], [-894, -222, ground.tree]]) {
              assert.equal(obstruction(field, x - origin.x, y - origin.y, 4), kind)
              assert.equal(open(x, y, 4), kind === undefined)
            }
          }
          for (const { x, y } of samples) {
            assert.ok(distance(x - origin.x, y - origin.y) < 4)
            if (Math.abs(x - site.x) >= recorded.width / 2) {
              assert.equal(obstruction(field, x - origin.x, y - origin.y, 4), undefined)
            }
          }
          assert.ok(distance(stale.x - origin.x, stale.y - origin.y) > 12)
        }
      }
    } finally {
      globalThis.OffscreenCanvas = previous
    }
  })
}

test('pre-street samples own the recorded rectangle across regional, neighboring and frontage routes', () => {
  const site = world.sites.find(s => s.id === 161824)
  const checkpoint = recordBattleArena({ seed: world.seed, layout: 3, battle: site }, generateLevel(site.seed, 10, site))
  const recorded = { id: site.id, ...restoreBattleArena(checkpoint) }
  recorded.terrain = { ...recorded.terrain, trail: [{ x: 0, y: 90 }], paths: [] }
  const crop = worldDistrict(world, site, true, recorded).terrain.world
  const half = recorded.width / 2
  const at = (dx, dy) => ({ x: site.x + dx, y: site.y + dy })
  const a = at(-half - 80, 0), b = at(half + 80, 0)
  const road = { a, b, radius: 11, surface: 'paving', offset: 50, bridge: false }
  const source = worldSurface(plan.seed, [road], [], plan.drainage, [])
  const other = { origin: at(0, 500), id: -1, edge: 10,
    streets: [{ a: { x: -half - 80, y: -560 }, b: { x: half + 80, y: -560 }, radius: 8, surface: 'dirt' }],
    footpaths: { doors: [{ a: at(-32, -130), b: at(32, -130), radius: 6 }] } }
  const networks = [other, crop.networks.find(n => n.id === site.id)]
  const lines = regionalLines([a, b], [{ origin: site, width: recorded.width, height: recorded.height }])
  assert.deepEqual(lines, [[a, at(-half, 0)], [at(half, 0), b]])
  for (const roads of [undefined, [road]]) {
    const surface = districtRoads(source, [{ networks }], a.x, site.y * projection - 200, b.x - a.x, 400, roads)
    for (const y of [0, -60, -130]) assert.ok(surface.roadAt(site.x, site.y + y) < -20)
    assert.ok(surface.roadAt(site.x, site.y + 90) > 0)
    assert.ok(surface.roadAt(site.x + half + 40, site.y) > 0)
    assert.ok(surface.roadAt(site.x - half - 40, site.y - 60) > 0)
  }
})

test('overlapping cities share street and lane samples and discard stale regional road aprons', () => {
  const city = world.sites.find(s => s.id === 380984)
  const neighbor = { ...world.sites.find(s => s.id === 380992), ...settlement('City') }
  const pair = { ...world, sites: world.sites.map(s => s.id === neighbor.id ? neighbor : s) }
  const dx = neighbor.x - city.x, dy = neighbor.y - city.y
  const level = worldDistrict(pair, city)
  const other = worldDistrict(pair, neighbor)
  assert.equal(Math.abs(dx), 768)
  assert.equal(Math.abs(dy), 768)
  assert.ok(other.terrain.paths.some(p => Math.abs(p.x + dx) < level.width / 2 && Math.abs(p.y + dy) < level.height / 2))
  checkOverlap(level, other, dx, dy)
  const saved = recordBattleArena({ seed: world.seed, layout: 3, battle: neighbor }, other)
  const recorded = { id: neighbor.id, ...restoreBattleArena(saved) }
  const adjacent = worldDistrict(world, city, true, recorded)
  checkOverlap(adjacent, other, dx, dy)
  const crop = adjacent.terrain.world
  const surface = districtRoads(world, [crop], city.x - 640, city.y * projection - 640, 1280, 1280, crop.roads)
  for (const p of other.terrain.trail) {
    if (Math.abs(p.x) > other.width / 2 || Math.abs(p.y) > other.height / 2) continue
    assert.ok(surface.roadAt(neighbor.x + p.x, neighbor.y + p.y) >= 0)
  }
  for (const { a, b } of adjacent.terrain.world.roads) {
    assert.ok(distanceToSegmentSquared(neighbor, a, b) >= (settlementEdge(other) - 1e-6) ** 2)
  }
  const terrain = { ...level.terrain, trail: [...level.terrain.trail, { x: dx, y: dy }] }
  const campaign = { seed: world.seed, layout: 3, battle: city }
  const restored = restoreBattleArena(recordBattleArena(campaign, { ...level, terrain }))
  const field = approachGround(pair, city, restored, { ...restored, id: city.id })
  checkOverlap(field, other, dx, dy)
})

test('a neighboring battle and open country respect a captured moat and its bridge', () => {
  const town = world.sites.find(s => s.id === 175876)
  const neighbor = world.sites.find(s => s.id === 185492)
  const { fort, buildings } = worldDistrict(world, town)
  assert.equal(fort.moat, 'full')
  const keep = buildings[fort.keep]
  const moat = moatGeometry(fort, keep)
  const level = worldDistrict(world, neighbor)
  const dx = town.x - neighbor.x, dy = town.y - neighbor.y
  const hut = { ...generateLevel(plan.seed, 1).buildings[0], x: dx + keep.x + 450, y: dy + keep.y + 260 }
  const battle = createHorde({ ...level, buildings: [...level.buildings, hut], roaming: true }, 1, unitCatalogs.demons)
  battle.expand(approachGround(world, neighbor, level))
  battle.select(unit.infantry)
  const size = unitFor('demons', unit.infantry).body.radius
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

test('mixed garrisons hold both gate flanks and patrol the same streets through an alarm after reload', () => {
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  for (const [id, race] of [[175876, 'humans'], [283484, 'demons']]) {
    const site = world.sites.find(s => s.id === id)
    const campaign = { seed: world.seed, layout: 3, battle: site }
    const original = worldDistrict(world, site)
    const arena = recordBattleArena(campaign, original)
    const level = restoreBattleArena(arena)
    assert.deepEqual(recordBattleArena(campaign, level), arena)
    assert.equal(level.race, race)
    const { guards, cityWall, fort, buildings, towers } = level
    const walls = citySections(cityWall)
    const standing = guards.filter(g => g.reserveFor === undefined)
    const sentries = standing.filter(g => g.creature.id === unitCatalogs[race].opening.frontline && !g.patrol)
    const battle = createHorde(level, 1)
    let frame = battle.snapshot()
    for (const index of cityWall.gates.slice(0, 2)) {
      const gate = walls[index]
      const entry = level.terrain.streets.find(s => distance(s.b, gate) < .01)
      const pair = sentries.filter(g => distance(gate, g) < 80)
      const outward = Math.atan2(gate.y - entry.a.y, gate.x - entry.a.x)
      for (const home of pair) assert.ok(Math.cos(frame.guards[guards.indexOf(home)].facing - outward) > .98)
      const sides = pair.map(g =>
        Math.sign((g.x - gate.x) * (entry.a.y - gate.y) - (g.y - gate.y) * (entry.a.x - gate.x)))
      assert.ok(sides.includes(-1) && sides.includes(1))
    }
    assert.ok(standing.some(g => g.creature.id === unitCatalogs[race].guards[2] && distance(g, fort.gate) < 80))
    assert.ok(standing.some(g => g.creature.appearance.kind === 'archer' && !g.patrol
      && walls.some(w => w.post && distance(w, g) < 80)))
    assert.ok(standing.some(g => g.creature.id === unitCatalogs[race].guards[1]
      && towers.some((t, i) => level.reserveTicks[i] && distance(g, t) < g.creature.behavior.aggro)))
    const patrols = guards.flatMap((g, i) => g.patrol ? [i] : [])
    assert.ok(patrols.length)
    for (const alarm of [false, true]) {
      if (alarm) {
        const approach = level.terrain.trail.find(p => cityClearance(cityWall, p.x, p.y) < -25
          && [...buildings, ...towers].some(t => distance(p, t) < 90))
        assert.ok(battle.spawn(approach))
        battle.erase(approach)
      }
      const routes = patrols.map(i => ({ i, legs: patrolLegs(guards[i]), stops: [...guards[i].patrol] }))
      for (let tick = 0; tick < 500 && routes.some(r => r.stops.length); tick++) {
        battle.advance()
        frame = battle.snapshot(frame.data.buffer)
        for (const { i, legs, stops } of routes) {
          const g = frame.guards[i]
          assert.ok(legs.some(([a, b]) => distanceToSegmentSquared(g, a, b) < .01))
          if (stops.length && distance(g, stops[0]) < .01) stops.shift()
        }
      }
      for (const route of routes) assert.equal(route.stops.length, 0)
      assert.equal(frame.keepGate.open, !alarm)
      assert.ok(cityWall.gates.every(i => frame.cityWall.open[i] === !alarm))
      for (const home of sentries) assert.equal(distance(frame.guards[guards.indexOf(home)], home), 0)
    }
  }
})

test('an alarm outside the city mobilizes a recruit who walks from exit to post', () => {
  const site = world.sites.find(s => s.id === 175876)
  const level = worldDistrict(world, site)
  const { towers, guards, buildings, cityWall } = level
  const battle = createHorde({ ...level, roster: [unit.engineer] }, 1, unitCatalogs.humans)
  let frame = battle.snapshot()
  function step() {
    battle.advance()
    frame = battle.snapshot(frame.data.buffer)
  }

  const recruit = guards.findIndex(({ reserveFor }) => reserveFor !== undefined)
  assert.ok(recruit >= 0, 'The district must have a recruit')
  const home = guards[recruit]
  const exit = producerDoor(level, home.reserveFor, home.creature.body.radius)
  assert.equal(frame.training[recruit], 0)
  const sites = [...buildings, ...towers]
  const approach = level.terrain.trail.find(p => cityClearance(cityWall, p.x, p.y) < -25
    && sites.some(t => Math.hypot(p.x - t.x, p.y - t.y) < 90))
  assert.ok(approach)
  assert.ok(battle.spawn(approach))
  battle.erase(approach)
  frame = battle.snapshot(frame.data.buffer)
  const training = frame.training[recruit]
  assert.ok(training > 0)
  for (let tick = 0; tick < training; tick++) step()
  assert.equal(frame.guards[recruit].spawnedAt, frame.tick)
  assert.deepEqual({ x: frame.guards[recruit].x, y: frame.guards[recruit].y }, exit)
  for (let tick = 0; tick < 60; tick++) step()
  assert.ok(Math.hypot(frame.guards[recruit].x - home.x, frame.guards[recruit].y - home.y) <= 16)
})

function checkRecruitWaves(level, point, waves) {
  const battle = createHorde(level, 1)
  const alert = () => {
    assert.ok(battle.spawn(point))
    battle.erase(point)
  }
  alert()
  let frame = battle.snapshot()
  const producers = frame.training.flatMap((ticks, index) => ticks ? [{ ticks, index }] : [])
  assert.ok(producers.length)
  const end = waves * Math.max(...producers.map(p => p.ticks)) + 90
  for (let tick = 1; tick <= end; tick++) {
    if (tick % 3000 === 0) alert()
    battle.advance()
    for (const { ticks, index } of producers) {
      const wave = Math.floor(tick / ticks), elapsed = tick % ticks
      if (!wave || wave > waves || (elapsed !== 0 && elapsed !== 90)) continue
      if (frame.tick !== tick) frame = battle.snapshot(frame.data.buffer)
      const home = level.guards[index]
      const { name, body } = home.creature
      const door = producerDoor(level, home.reserveFor, body.radius)
      const group = frame.guards.filter((g, i) => g.hp && (i === index || g.template === index))
      const label = `${name} at tower ${home.reserveFor}, wave ${wave}`
      assert.equal(group.length, wave, label)
      const recruit = group.at(-1)
      assert.equal(recruit.spawnedAt, tick - elapsed, label)
      if (!elapsed) assert.deepEqual({ x: recruit.x, y: recruit.y }, door, label)
      else {
        for (const g of group) assert.ok(Math.hypot(g.x - door.x, g.y - door.y) >= 2 * body.radius, label)
      }
    }
  }
}

test('a Hell Portal deploys Imps inside its keep through the third wave', () => {
  const level = worldDistrict(world, world.sites.find(s => s.id === 283484))
  const sites = [...level.buildings, ...level.towers]
  const point = level.terrain.trail.find(p => cityClearance(level.cityWall, p.x, p.y) < -25
    && sites.some(t => Math.hypot(p.x - t.x, p.y - t.y) < 90))
  const portal = level.towers.length + level.fort.keep
  const post = level.guards.find(g => g.reserveFor === portal)
  assert.equal(post.creature.id, unit.worker)
  assert.equal(post.creature.race, 'demons')
  checkRecruitWaves(level, point, 3)
})

test('Gorge Maws clear the Maw Pen exit across eight waves', () => {
  const tower = { kind: 'menagerie', x: 0, y: 0, maxHp: 2160 }
  const creature = settlementUnit('demons', unit.medic)
  const door = recruitDoor('demons', tower, creature.body.radius)
  const guards = [{ x: door.x, y: door.y + 2 * creature.body.radius + 1, creature, reserveFor: 0 }]
  const level = { ...generateLevel(417, 1), race: 'demons', number: 40, terrain: undefined, buildings: [], towers: [tower], guards }
  checkRecruitWaves(level, { x: -90, y: 0 }, 8)
})

test('the last moated keep is within attack reach from the bridge approach', () => {
  const site = world.sites.find(s => s.id === 175876)
  const level = worldDistrict(world, site)
  const { fort, buildings } = level
  assert.equal(fort?.moat, 'full')
  const keep = buildings[fort.keep]
  const { bridge } = moatGeometry(fort, keep)
  const battle = createHorde({ ...level, roster: [unit.engineer],
    buildings: [keep], towers: [], guards: [], reserveTicks: [], cityWall: undefined }, 1, unitCatalogs.humans)
  let frame = battle.snapshot()
  function step() {
    battle.advance()
    frame = battle.snapshot(frame.data.buffer)
  }
  const spawn = { x: fort.gate.x, y: bridge.bottom + 24 }
  const { body, powers: [attack] } = unitFor('humans', unit.engineer)
  const reach = siteFootprint(keep, siteSpec(level, fort.keep)).radius + body.radius + attack.trigger
  battle.select(unit.engineer)
  battle.spawn(spawn)
  frame = battle.snapshot(frame.data.buffer)
  assert.equal(frame.count, 1)
  const inReach = () => frame.data.some((x, i) =>
    i % stride === 0 && Math.hypot(x - keep.x, frame.data[i + 1] - keep.y) <= reach)
  const geometry = fortGeometry(fort)
  assert.equal(frame.keepGate.open, false)
  assert.ok(frame.keepGate.hp > 0 && frame.keepGate.hp < fort.maxHp)
  for (let tick = 0; tick < 1200 && !inReach(); tick++) {
    if (tick % 3 === 0) {
      for (const lane of [0, -1, 1, -2, 2]) battle.spawn({ ...spawn, x: spawn.x + lane * (body.radius * 2 + 1) })
    }
    const closed = frame.keepGate.hp > 0
    step()
    if (closed) {
      for (let i = 0; i < frame.data.length; i += stride) {
        const p = fortPoint(keep, frame.data[i], frame.data[i + 1], geometry)
        assert.ok(Math.max(Math.abs(p.x - keep.x), Math.abs(p.y - keep.y)) >= geometry.extent, 'Entry before gate destruction')
      }
    }
  }
  assert.equal(frame.keepGate.hp, 0)
  assert.ok(inReach(), 'A Battering Ram must reach the keep from outside the moat')
  assert.ok(frame.wallHp.every(hp => hp === fort.maxHp), 'The bridge leads through the gate, away from adjacent walls')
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

function groveSheet() {
  const groves = pixels(canopyWidth, landscapeHeight)
  paintLandmarks(groves, 0)
  return groves.ctx.getImageData(0, 0, canopyWidth, landscapeHeight)
}

function atlasPainter(recorded) {
  return paintWorldAtlas({ ...atlasPlan(plan), recorded }, groveSheet())
}

test('a live town rebuild paints the same capital streets and buildings as a reload', t => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  t.after(() => { globalThis.OffscreenCanvas = previous })
  const source = structuredClone(atlasPlan(plan))
  const painter = paintWorldAtlas(source, groveSheet())
  const near = atlas => atlas.tile(-64, -64, 128, 1)
  const regional = atlas => atlas.tile(-512, -512, 128, 8).canvas.data()
  assert.ok(!near(painter).settlements.some(s => s.id === 0))
  painter.rebuild({ id: 0, race: 'humans', level: 1 })
  assert.equal(near(painter).settlements.find(s => s.id === 0).race, 'humans')
  regional(painter)
  painter.rebuild({ id: 0, race: 'demons', level: 8 })
  const reload = paintWorldAtlas(structuredClone(source), groveSheet())
  const current = near(painter)
  const expected = near(reload)
  assert.equal(current.settlements.find(s => s.id === 0).race, 'demons')
  assert.deepEqual(current.settlements, expected.settlements)
  assert.deepEqual(current.canvas.data(), expected.canvas.data())
  assert.deepEqual(regional(painter), regional(reload))
})

test('restoring patrols keeps the original grove roots and crown sizes', () => {
  const site = world.sites.find(s => s.id === 190264)
  const level = worldDistrict(world, site)
  const arena = recordBattleArena({ seed: world.seed, layout: 3, battle: site }, level)
  const recorded = { id: site.id, ...restoreBattleArena(arena) }
  const restored = worldDistrict(world, site, true, recorded)
  const sample = ({ lots, paths, grove }) => worldTrees(world, site.x - level.width / 2, site.y - level.height / 2,
    site.x + level.width / 2, site.y + level.height / 2, lots, (x, y) => segmentDepth(x, y, paths), groveSpacing, level.version, grove)
  assert.deepEqual(sample(restored.terrain.world), sample(level.terrain.world))
})

test('a wide saved district stays visible and playable beyond the generated crop', () => {
  const site = world.sites.find(s => s.id === 166412)
  const original = worldDistrict(world, site)
  const width = 2400
  const cells = new Array(width * original.height / tile ** 2).fill(ground.grass)
  const x = 1098, y = 6
  cells[cellAt({ width, height: original.height }, x, y)] = ground.water
  const arena = { ...original, width, terrain: { ...original.terrain, cells } }
  const checkpoint = recordBattleArena({ seed: world.seed, layout: 3, battle: site }, arena)
  const recorded = { id: site.id, ...restoreBattleArena(checkpoint) }
  const bounds = { left: site.x + 2300, right: site.x + 2320, top: site.y * projection, bottom: site.y * projection + 20 }
  assert.ok(inBattleReach(site, bounds, recorded))
  assert.ok(!inBattleReach(site, bounds, original))
  const probe = openCountryGround(world, recorded)
  assert.equal(probe(site.x + x, site.y + y, 4), false)
  assert.equal(probe(site.x + x - tile, site.y + y, 4), true)
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const { tile } = atlasPainter(recorded)
    const result = tile(site.x + x, Math.round(site.y * projection), 64, 1)
    assert.deepEqual(result.settlements.filter(s => s.id === site.id).map(s => s.buildings), [recorded.buildings])
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})

test('districts reuse nearby layouts and rebuild the same geometry after a long pan', () => {
  const site = world.sites.find(s => s.id === 175876)
  const at = s => atlasDistricts(world, s.x, s.y, 0, 0).find(d => d.site.id === s.id)
  const initial = at(site)
  const level = worldDistrict(world, site)
  assert.equal(level.buildings, initial.level.buildings)
  for (const other of world.sites.slice(1, 60)) at(other)
  const rebuilt = at(site)
  assert.notEqual(rebuilt, initial)
  assert.deepEqual(rebuilt, initial)
})

test('settled icon views refine each base level without moving the battle threshold', () => {
  const steps = [.223, .084, .075, .064, .045, .032, .022, .016, .011, .008125, .006].map(zoom => {
    const view = { x: 0, y: 0, zoom }
    const step = atlasStep(zoom)
    assert.equal(atDrawingScale(zoom), false)
    assert.ok(step <= 2 ** atlasTileLevel(zoom))
    return tileStep(tileRange(view, 1152, 720, step).size)
  })
  assert.deepEqual(steps, [8, 12, 16, 24, 32, 48, 64, 96, 128, 192, overviewStep])
})

test('a zoom layer waits for the last visible tile, including across the world origin', () => {
  const size = 256
  const screen = { left: -100, top: -256, right: 256, bottom: 1 }
  const cache = new Map()
  for (const [left, top] of [[-256, -256], [0, -256], [-256, 0]]) cache.set(tileKey({ left, top, size }), true)
  cache.set(tileKey({ left: 0, top: 0, size: size * 2 }), true)
  assert.equal(coversScreen(screen, size, cache), false)
  const last = tileKey({ left: 0, top: 0, size })
  cache.set(last, false)
  assert.equal(coversScreen(screen, size, cache, Boolean), false)
  assert.equal(coversScreen({ ...screen, bottom: 0 }, size, cache, Boolean), true)
  cache.set(last, true)
  assert.equal(coversScreen(screen, size, cache, Boolean), true)
})

const fissure = { x: 1492, y: -4515 }

function assertFissure(pixels) {
  assert.ok(pixels.some((r, i) => i % 4 === 0 && r < 60 && pixels[i + 1] < 40), 'shaded wall')
  assert.ok(pixels.some((r, i) => i % 4 === 0 && r === 0xe8 && pixels[i + 1] === 0x44 && pixels[i + 2] === 0x24), 'molten core')
}

test('a pending inspection shoreline survives preparing a lava tile before drawing', t => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  t.after(() => { globalThis.OffscreenCanvas = previous })
  const { prepareTile } = atlasPainter()
  const shore = () => prepareTile(-32, 15303, 256, .25)
  const immediate = shore().draw()
  const pending = shore()
  prepareTile(fissure.x - 48, fissure.y - 32, 256, .25)
  const delayed = pending.draw()
  const crop = tile => tile.canvas.getContext('2d').getImageData(worldTileApron, worldTileApron, 256, 256).data
  const expected = crop(immediate)
  assert.equal(crop(delayed).findIndex((value, i) => value !== expected[i]), -1)
  assert.deepEqual(delayed.depth, immediate.depth)
})

test('wide battle tiles keep volcanic fissures fixed when the camera moves', () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const { tile } = atlasPainter()
    const step = 2 ** atlasTileLevel(.224)
    const sample = (x, offset) => tile(x, fissure.y - 128 * step, 256, step).canvas.getContext('2d')
      .getImageData(worldTileApron + offset, worldTileApron, 128, 256).data
    const ash = sample(fissure.x - 192 * step, 128)
    assert.deepEqual(ash, sample(fissure.x - 64 * step, 0))
    assertFissure(ash)
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})

test('the same gate approach replaces the regional center on both sides of drawing zoom', () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const { tile } = atlasPainter()
    const site = plan.sites.find(s => s.id === 175876)
    const y = Math.round(site.y * projection)
    const paving = [0x766658, 0x8e7c6a, 0xa59580, 0xb8a791, 0xd2c0a3]
    for (const zoom of [.223, .224]) {
      const step = 2 ** atlasTileLevel(zoom)
      const { canvas, settlements } = tile(site.x - 256, y - 432, 128, step)
      assert.equal(settlements.some(s => s.id === site.id), atDrawingScale(zoom))
      const color = (dx, dy) => {
        const [r, g, b] = canvas.getContext('2d').getImageData(worldTileApron + Math.round((256 + dx) / step),
          worldTileApron + Math.round((432 + dy) / step), 1, 1).data
        return r << 16 | g << 8 | b
      }
      for (const [x, y] of [[112, -176], [168, -208], [196, -240], [220, -272]]) assert.ok(paving.includes(color(x, y)))
      assert.ok(!paving.includes(color(0, 0)))
    }
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})

test('gate lamp marks use the inspection grid and match across shifted crops', () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const { tile } = atlasPainter()
    const site = plan.sites.find(s => s.id === 175876)
    const lamp = worldDistrict(world, site).terrain.world.props.flatMap(b => b.props).find(p => p.kind === 'lamp')
    const x = site.x + lamp.x, y = Math.round(site.y * projection) + Math.round(lamp.y * projection) + 1
    for (const scale of [2, 4]) {
      const sample = offset => tile(x - offset, y - 24, 64 * scale, 1 / scale).canvas.getContext('2d')
        .getImageData(worldTileApron + (offset - 8) * scale, worldTileApron + 24 * scale, 32 * scale, 16 * scale).data
      const pixels = sample(16)
      assert.deepEqual(pixels, sample(32))
      const chip = i => [...pixels.slice(i, i + 3)]
      const start = 4 * (8 - propRadius.lamp) * scale
      assert.notDeepEqual(chip(start), [214, 172, 104])
      assert.deepEqual(chip(start + 4 * 32 * scale * scale), [214, 172, 104])
    }
  } finally {
    globalThis.OffscreenCanvas = previous
  }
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

test('tiles from drawing scale through inspection request local art and match pixels and depth across seams', async () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const legacy = atlasPainter()
    const island = planWorld(401, 4)
    const current = paintWorldAtlas(atlasPlan(island), groveSheet())
    const { centerX, centerY } = worldGrid(island.seed, 4)
    assert.deepEqual(current.center, { x: centerX, y: centerY * projection })
    const ridge = island.ridges.find(r => r.y > worldHeight / 2 && r.radius > 220)
    assert.ok(ridge)
    assert.equal(current.prepareTile(0, 0, 256, 1).needs.size, 0)
    async function draw(atlas, x, y, scale) {
      const job = atlas.prepareTile(x, y, 256, 1 / scale)
      const pages = new Map()
      for (const key of job.needs) {
        assert.ok(key === 'ridges' || key.endsWith('-' + scale))
        const src = await sheetImage('terrain-' + key)
        const { ctx } = pixels(src.width, src.height)
        ctx.drawImage(src, 0, 0)
        pages.set(key, ctx.getImageData(0, 0, src.width, src.height))
      }
      return { ...job.draw(pages), needs: job.needs }
    }
    // Water painted over the base terrain must still move, including the
    // fast path for tiles that lie entirely beneath a Moonfall lake.
    for (const [x, y, kind] of [[16008, -4548, 'wave'], [-22776, 3900, 'coal']]) {
      const moat = await draw(legacy, x - 32, y - 32, 4)
      assert.ok(moat.needs.has('stake-4') && moat.accents.some(a => a.kind === kind))
    }
    const flooded = atlasPainter()
    flooded.scars([{ x: 0, y: 0, spell: 'moonfall', radius: 1200, destroyed: [] }])
    for (const x of [0, 900]) {
      const lake = await draw(flooded, x, -32, 4)
      assert.ok(lake.accents.some(a => a.kind === 'wave'))
      assert.ok(lake.accents.every(a => a.kind === 'wave' || a.kind === 'foam'))
    }
    // Both the ash/loam edge and the inland beach edge should use all four
    // positions within a world pixel, even on a shallow diagonal.
    const coast = await draw(current, -46624, -13200, 4)
    const shore = coast.canvas.getContext('2d').getImageData(worldTileApron, worldTileApron, 256, 256).data
    const sandRows = [0, 0, 0, 0], soilColumns = [0, 0, 0, 0]
    for (let x = 0; x < 256; x++) {
      for (let y = 0; y < 256; y++) {
        const k = (y * 256 + x) * 4
        if (shore[k + 1] > 145) {
          sandRows[y % 4]++
          break
        }
        if (x && shore[k + 1] - shore[k + 2] > 24 && shore[k - 3] - shore[k - 2] < 12) soilColumns[x % 4]++
      }
    }
    for (const counts of [sandRows, soilColumns]) assert.ok(Math.min(...counts) > Math.max(...counts) / 3, counts.join(','))
    assert.equal(current.prepareTile(ridge.x, ridge.y * projection, 256, 2 ** atlasTileLevel(.223)).needs.size, 0)
    for (const zoom of [.224, .448, .71, 2.1, 5]) {
      const step = 2 ** atlasTileLevel(zoom)
      const scale = 1 / step, size = 256 * step
      // The dry wash and turf bank extend into the shifted tile from beyond its apron.
      if (scale > 1) for (const [x, y, feature] of [
        [-32, -15032, 'liquid'], [-32, 15303, 'shore'], [-32, -8612, 'liquid'],
        [fissure.x - size * .75, fissure.y - size / 2, 'fissure'],
        [3470 + 30 - size / 2, -5205 - size / 2, 'wash'],
        [4260 + 30 - size / 2, -3376 - size / 2, 'turf'],
      ]) {
        const a = await draw(legacy, x, y, scale)
        const b = await draw(legacy, x + size / 2, y, scale)
        const sample = (tile, offset) => tile.canvas.getContext('2d').getImageData(
          worldTileApron + offset, worldTileApron, 128, 256).data
        const pixels = sample(a, 128), sampleRight = sample(b, 0)
        assert.equal(pixels.findIndex((v, i) => v !== sampleRight[i]), -1, [x, y, scale].join(','))
        if (feature === 'liquid' || feature === 'shore') {
          const lights = a.accents.filter(p => ['glint', 'wave', 'foam', 'coal', 'spark'].includes(p.kind))
          assert.ok(lights.length && lights.length <= (scale === 4 ? 48 : 5))
          const surf = (tile, offset) => {
            const crests = []
            for (const { kind, x, y, hash, pose, dx, dy } of tile.accents ?? []) {
              if (kind !== 'surf') continue
              assert.ok(x >= worldTileApron && x + pose.width <= worldTileApron + 256)
              assert.ok(y >= worldTileApron && y + pose.height <= worldTileApron + 256)
              assert.ok(dx || dy)
              const foam = new Uint32Array(pose.width * pose.height)
              paintPose(foam, pose.changes)
              foam.forEach((color, k) => {
                const u = x + k % pose.width - worldTileApron - offset
                if (color && u >= 0 && u < 128) crests.push([u, y + Math.floor(k / pose.width), color, hash, dx, dy])
              })
            }
            return crests.sort()
          }
          const crests = surf(a, 128)
          assert.equal(crests.length > 0, feature === 'shore' && scale === 4)
          assert.deepEqual(crests, surf(b, 0))
        }
        if (feature === 'fissure') assertFissure(pixels)
        for (const point of a.accents ?? []) {
          assert.ok(point.x >= worldTileApron && point.x + 2 <= worldTileApron + 256)
          assert.ok(point.y >= worldTileApron && point.y < worldTileApron + 256)
        }
      }
      const west = Math.floor(ridge.x / size) * size, north = Math.floor(ridge.y * projection / size) * size
      for (const [atlas, x, y, key] of [
        [legacy, -52, 48, 'oak-0-' + scale], [legacy, -68976, -21920, 'ridges'],
        [legacy, 15792, 9568, 'sculpture-0-' + scale],
        [legacy, 15944, -4492, 'stake-' + scale], [current, west, north, 'ridges'],
      ]) {
        if (scale <= 1 && key !== 'ridges') continue
        const a = await draw(atlas, x, y, scale)
        const b = await draw(atlas, x + size / 2, y, scale)
        assert.ok(a.needs.has(key), key)
        if (scale <= 1) {
          assert.deepEqual([...a.needs], ['ridges'])
          assert.notDeepEqual(a.depth, atlas.tile(x, y, 256, step).depth)
        }
        if (key.startsWith('oak')) {
          assert.deepEqual([...a.needs].sort(), ['meadow-' + scale, key])
          const crowns = (a.accents ?? []).filter(p => p.kind === 'crown')
          assert.equal(crowns.length > 0, scale === 4)
          for (const { x, y, pose } of crowns) {
            assert.ok(x >= worldTileApron && x + pose.width <= worldTileApron + 256)
            assert.ok(y >= worldTileApron && y + pose.height <= worldTileApron + 256)
            assert.ok(pose.changes.length > 0)
          }
        }
        const crop = (tile, offset) => tile.canvas.getContext('2d').getImageData(
          worldTileApron + offset, worldTileApron, 128, 256).data
        const left = crop(a, 128), right = crop(b, 0)
        assert.equal(left.findIndex((v, i) => v !== right[i]), -1, key)
        assert.ok(left.every((v, i) => i % 4 !== 3 || v === 255))
        if (key.startsWith('stake')) continue
        const pitch = Math.max(1, step), stride = size / pitch
        assert.equal(a.depth.length, stride * stride)
        for (let j = 0; j < stride; j++)
          assert.deepEqual(a.depth.subarray(j * stride + stride / 2, (j + 1) * stride), b.depth.subarray(j * stride, j * stride + stride / 2))
        if (atlas === current) {
          const cache = new Map([[tileKey({ left: x, top: y, size }), a]])
          const strips = approachDepth(cache, size, x, y, { cx: 0, cy: 0, w: size, h: size })
          const column = Math.floor((ridge.x - x) / pitch) * pitch
          assert.ok(strips.some((x, i) => i % 8 === 0 && x === column && strips[i + 4] === pitch && strips[i + 6] > 0))
        }
      }
    }
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})

test('the permanent overview covers the projected world and aligns ocean shading with distant tiles', () => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  try {
    const { overview, tile, oceanTile } = atlasPainter()
    const base = overview()
    assert.ok(base.width * overviewStep >= worldWidth && base.height * overviewStep >= worldHeight * projection)
    const crop = (image, x, y) => image.getContext('2d').getImageData(x, y, 64, 64).data
    function checkTile(x, y) {
      const { canvas } = tile(x * overviewStep, y * overviewStep, 64, overviewStep)
      const region = crop(canvas, worldTileApron, worldTileApron)
      const overviewPixels = crop(base, base.width / 2 + x, base.height / 2 + y)
      // Subpixel line coverage can round by one channel value at a different canvas origin.
      assert.ok(region.every((value, i) => i % 4 === 3 ? value === 255 : Math.abs(value - overviewPixels[i]) <= 1))
      return region
    }
    checkTile(-32, -32)
    const east = 192 // Seed 417's eastern shelf and open ocean.
    const region = checkTile(east, 0)
    const deep = new Set(), shelf = new Set()
    for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
      const z = world.relief.elevation((east + i) * overviewStep, j * overviewStep / projection)
      const k = 4 * (j * 64 + i)
      const brightness = region[k] + region[k + 1] + region[k + 2]
      if (z < -1000) deep.add(brightness)
      if (z > -80 && z < 0) shelf.add(brightness)
    }
    assert.ok(deep.size >= 3)
    assert.ok(shelf.size && Math.max(...deep) < Math.min(...shelf))

    const edge = world.relief.grid.right
    const across = tile(edge - 32 * overviewStep, 0, 128, overviewStep)
    const outside = oceanTile(edge + 32 * overviewStep, 0, 64, overviewStep)
    const ocean = crop(outside, worldTileApron, worldTileApron)
    assert.deepEqual(ocean, crop(across.canvas, worldTileApron + 64, worldTileApron))
    const shades = new Set()
    for (let k = 0; k < ocean.length; k += 4) {
      const r = ocean[k], g = ocean[k + 1], b = ocean[k + 2]
      assert.ok(r < g && g < b && ocean[k + 3] === 255)
      shades.add(r + g + b)
    }
    assert.ok(shades.size >= 3 && Math.max(...shades) < Math.min(...shelf))
  } finally {
    globalThis.OffscreenCanvas = previous
  }
})

test('fast mouse wheel reversals only zoom, even at a Mac trackpad notch boundary', () => {
  const { read } = bindWheelGesture()
  const step = { deltaMode: 0, ctrlKey: false, deltaX: 0 }
  for (const [i, deltaY] of [100, 40, -100, 100, -100, 40, -40, 4].entries()) {
    assert.equal(read({ ...step, deltaY, wheelDeltaY: -120 * Math.sign(deltaY), timeStamp: i * 25 }), 'wheel')
  }
  assert.equal(read({ ...step, deltaY: 40, wheelDeltaY: -120, timeStamp: 500 }), 'wheel')
  assert.equal(read({ ...step, deltaY: -39.9, wheelDeltaY: 120, timeStamp: 650 }), 'wheel')
  assert.equal(read({ ...step, deltaY: -100, timeStamp: 700 }), 'wheel')
  assert.equal(read({ ...step, deltaY: 3, deltaMode: 1, timeStamp: 900 }), 'wheel')
})

test('trackpad gestures ignore the other motion until a pause or reset', () => {
  const { read, reset } = bindWheelGesture()
  const pan = { deltaMode: 0, ctrlKey: false, deltaX: 0, deltaY: 12, wheelDeltaY: -36 }
  const pinch = { ...pan, ctrlKey: true }
  assert.equal(read({ ...pan, timeStamp: 0 }), 'pan')
  assert.equal(read({ ...pinch, timeStamp: 8 }), undefined)
  assert.equal(read({ ...pan, deltaY: 40, wheelDeltaY: -120, timeStamp: 16 }), 'pan')
  assert.equal(read({ ...pan, deltaY: -80, wheelDeltaY: 240, timeStamp: 24 }), 'pan')
  assert.equal(read({ ...pan, deltaY: 120, wheelDeltaY: -120, timeStamp: 32 }), 'pan')
  assert.equal(read({ ...pinch, timeStamp: 200 }), 'pinch')
  assert.equal(read({ ...pan, deltaX: -16, timeStamp: 210 }), undefined)
  assert.equal(read({ ...pan, timeStamp: 220 }), undefined)
  reset()
  assert.equal(read({ ...pan, deltaX: -16, timeStamp: 230 }), 'pan')
  assert.equal(read({ ...pan, deltaY: 100, wheelDeltaY: -120, timeStamp: 240 }), 'wheel')
})

test('a two-finger pan ignores noise and stays at the same scale even if the fingers spread', () => {
  const view = { x: 0, y: 0, zoom: 1 }
  const limits = { min: .25, max: 4 }
  const start = { anchor: { x: 0, y: 0 }, span: 100 }
  assert.equal(touchGesture(view, start, { anchor: { x: -2, y: 3 }, span: 106 }, limits), undefined)
  const pan = touchGesture(view, start, { anchor: { x: 3, y: 4 }, span: 102 }, limits)
  assert.equal(pan.mode, 'pan')
  assert.ok(Math.hypot(pan.view.x, pan.view.y) <= 1.01)
  const slide = touchGesture(pan.view, pan, { anchor: { x: -7, y: 14 }, span: 180 }, limits)
  assert.equal(slide.view.zoom, view.zoom)
  assert.equal(slide.view.x, pan.view.x + 10)
  assert.equal(slide.view.y, pan.view.y - 10)
})

test('a leading finger gives its partner one frame to follow before locking a pinch', () => {
  const limits = { min: .25, max: 4 }
  const view = { x: 0, y: 0, zoom: 1 }
  const start = { anchor: { x: 0, y: 0 }, span: 100 }
  const leading = { anchor: { x: 5, y: 0 }, span: 110 }
  const wait = touchGesture(view, start, leading, limits)
  assert.equal(wait.mode, undefined)
  assert.deepEqual(wait.view, view)
  const pan = touchGesture(view, wait, { anchor: { x: 10, y: 0 }, span: 100 }, limits)
  assert.equal(pan.mode, 'pan')
  assert.equal(pan.view.zoom, view.zoom)
  const pinch = touchGesture(view, wait, leading, limits)
  assert.equal(pinch.mode, 'zoom')
  assert.ok(pinch.view.zoom > view.zoom)
})

test('a pinch holds its initial midpoint through lateral movement, scale limits and reversal', () => {
  const limits = { min: .25, max: 2 }
  const view = { x: 87, y: 92, zoom: 1 }
  const anchor = { x: -72, y: 48 }
  const moved = { x: 96, y: 24 }
  const pinch = touchGesture(view, { anchor, span: 100 }, { anchor, span: 109 }, limits)
  assert.equal(pinch.mode, 'zoom')
  assert.ok(pinch.view.zoom > 1 && pinch.view.zoom < 1.01)
  const slide = touchGesture(pinch.view, pinch, { anchor: moved, span: 109 }, limits)
  assert.deepEqual(slide.view, pinch.view)
  const spread = touchGesture(slide.view, slide, { anchor: moved, span: 300 }, limits)
  assert.equal(spread.view.zoom, limits.max)
  const reverse = touchGesture(spread.view, spread, { anchor: moved, span: 260 }, limits)
  assert.ok(reverse.view.zoom < limits.max)
  for (const { x, y, zoom } of [pinch.view, spread.view, reverse.view, zoomAt(view, anchor, anchor, .5)]) {
    assert.ok(Math.abs(x + anchor.x / zoom - (view.x + anchor.x)) < 1e-10)
    assert.ok(Math.abs(y + anchor.y / zoom - (view.y + anchor.y)) < 1e-10)
  }
})

test('zoom lesson tracks the current scale in both directions up to the world overview', () => {
  const limits = { max: 8, min: 1 / 32 }
  const progress = zoom => zoomOutProgress(zoom, limits)
  assert.deepEqual([8, 2, .5, 2, .125, limits.min].map(progress), [0, .25, .5, .25, .75, 1])
  assert.ok(progress(limits.min * 1.001) < 1)
})

test('visible sheets reveal together without resetting older detail or waiting indefinitely', () => {
  const archer = { ready: 10, weight: 0 }
  const wall = { ready: 100, weight: 0 }
  fadeDetails([archer], 10, true)
  fadeDetails([archer, wall], 100, true)
  assert.equal(archer.weight, 0)
  fadeDetails([archer, wall], 130, false)
  fadeDetails([archer, wall], 210, false)
  assert.equal(archer.weight, .5)
  assert.equal(wall.weight, archer.weight)

  const house = { ready: 240, weight: 0 }
  const visible = [archer, wall, house]
  fadeDetails(visible, 240, true)
  fadeDetails(visible, 460, true)
  assert.equal(archer.weight, 1)
  assert.equal(house.weight, 0)
  fadeDetails(visible, 620, true)
  assert.equal(house.weight, 1)
})

test('the opening uses close detail only when the clearing fits between the controls', () => {
  const level = firstBattle(plan.seed, 4)
  const start = (width, height) => openingLimits(plan.capital, level, width, height, 32).start.zoom
  for (const [width, height] of [[1728, 997], [390, 844], [844, 390], [1440, 900], [1280, 800], [1580, 974], [320, 568]]) {
    const { cx, cy, h } = levelViewport(width, height, level)
    const { x, y } = openingWizard(width, height, level.version)
    assert.ok(Math.abs(cy - h / 2) <= 28)
    assert.ok(x < 0 && y < 0 && cx + x >= 30 && cy + y * projection >= 78)
    assert.equal(obstruction(level, x, y, 12), undefined)
  }
  const zoom = start(1728, 997)
  assert.ok(Math.abs(zoom - 2.15) < .005)
  assert.deepEqual([2.099, 2.1, zoom, 4.999, 5].map(atlasTileLevel), [0, -1, -1, -1, -2])
  const frame = battleWindow(levelViewport(1728, 997, level))
  assert.equal(actorDensity(frame, 1, zoom), 2)
  assert.equal(actorDensity(frame, 1, 2.099), 1)
  assert.equal(actorDensity(frame, 2, 2.099), 2)
  assert.equal(actorDensity({ ...frame, w: 2304 }, 1, zoom), 1)
  assert.equal(actorDensity({ ...frame, w: 768 }, 4, 5), 4)
  assert.equal(start(1584, 1200), 2)
  assert.equal(start(1920, 1200), 1920 / 792)
  assert.equal(start(2160, 795), 1.5)
  assert.equal(start(390, 844), 390 / 284)
  assert.ok(start(2560, 1440) > zoom)
})

test('reload keeps the exact camera only for a valid view of the same campaign and layout', () => {
  const bounds = { left: -50000, top: -25000, right: 50000, bottom: 25000 }
  const restore = record => savedCamera(JSON.stringify(record), 'current', 5, bounds)
  const position = { x: -12436.3, y: 8432.125 }
  const saved = { runId: 'current', layout: 5, ...position, zoom: .08 }
  for (const zoom of [.008, .08, 1.7365, 6]) {
    assert.deepEqual(restore({ ...saved, zoom }), { ...position, zoom })
  }
  assert.equal(savedCamera(null, 'current', 5, bounds), undefined)
  for (const invalid of [{ runId: 'previous' }, { layout: 4 }, { x: '1' }, { y: null }, { x: 50001 }, { zoom: 0 }, { zoom: 33 }]) {
    assert.equal(restore({ ...saved, ...invalid }), undefined)
  }
})

test('Home centers the wizard at icon scale just before troops appear', () => {
  const wizard = { x: -1834, y: 765 }
  const view = homeView(wizard)
  assert.equal(view.x, wizard.x)
  assert.equal(view.y, wizard.y * projection)
  assert.ok(!atDrawingScale(view.zoom))
  assert.ok(atDrawingScale(view.zoom + .001))
})

test('legendary spells move the camera only when the casting range exceeds the screen', () => {
  const wizard = { x: -1800, y: 765 }
  for (const [width, height, zoom] of [[1200, 800, .3], [2000, 500, .25]]) {
    const focus = current => spellRangeView(current, wizard, 2000, width, height)
    assert.equal(focus(.01), undefined)
    assert.equal(focus(zoom), undefined)
    assert.deepEqual(focus(.4), { x: wizard.x, y: wizard.y * projection, zoom })
  }
})

test('defeat centers before the fall and holds the last pose on black before the message', () => {
  const poses = new Set()
  for (let ms = 0; ms < 2000; ms += 16) {
    const stage = defeatScene(ms, false)
    assert.equal(stage.done, false)
    if (stage.frame < 0) continue
    assert.equal(stage.focus, 1)
    poses.add(stage.frame)
  }
  assert.deepEqual([...poses], [0, 1, 2, 3, 4, 5])
  const still = defeatScene(1500, false)
  assert.equal(still.shade, 1)
  assert.equal(still.opacity, 1)
  assert.equal(still.frame, 5)
  assert.equal(defeatScene(0, true).frame, still.frame)
  assert.equal(defeatScene(0, true).focus, 1)
  assert.equal(defeatScene(2100, false).done, true)
})

test('defeat brings the wizard steadily into frame from distant battles and extreme close-ups', () => {
  const wizard = { x: 1820, y: -654 }
  for (const [width, height, zoom] of [[1440, 900, .224], [390, 844, 1], [844, 390, 32]]) {
    const from = { x: -300, y: 120, zoom }
    let distance = Infinity
    for (let step = 0; step <= 20; step++) {
      const view = defeatView(from, wizard, step / 20, width, height)
      assert.ok(atDrawingScale(view.zoom))
      const next = Math.hypot(wizard.x - view.x, wizard.y * projection - 34 - view.y) * view.zoom
      assert.ok(next < distance)
      distance = next
    }
    assert.equal(distance, 0)
  }
})

test('the movement lesson releases the opening view bounds but keeps the opening zoom limit', () => {
  const site = plan.capital
  const level = worldDistrict(world, site)
  for (const [width, height] of [[390, 844], [1440, 900], [3440, 1040]]) {
    const limits = openingLimits(site, level, width, height, Math.max(3.5, width / 792))
    const { start, max } = limits
    const frame = { left: -width / 2, right: width / 2, top: -height / 2, bottom: height / 2 }
    const opening = atlasWindow(start, frame)
    const move = view => constrainView(view, limits, width, height)
    const pan = { min: start.zoom, max, bounds: {
      left: -worldWidth / 2, right: worldWidth / 2, top: -worldHeight * projection / 2, bottom: worldHeight * projection / 2,
    } }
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
      assert.deepEqual(constrainView({ x, y, zoom: .01 }, pan, width, height), { x, y, zoom: start.zoom })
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
    const sites = ['humans', 'demons'].flatMap(race => ['Citadel', 'Metropolis'].map(kind =>
      plan.sites.find(s => s.race === race && s.kind === kind && settlementPlan(world, s).fort?.moat)))
    for (const site of sites) {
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
      assert.deepEqual(district.cityWall, restored.cityWall)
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
    const free = planWorld(plan.seed, 3, { mode: 'freePlay' })
    const { tile } = paintWorldAtlas(atlasPlan(free), groveSheet())
    const site = free.sites[1]
    const field = worldDistrict(materializeWorld(free), site).terrain.plots.find(p => p.x === -14 && p.y === 179)
    const x = site.x + field.x, y = Math.round(site.y * projection) + Math.round(field.y * projection)
    const size = atlasTileSize
    const left = Math.floor(x / size) * size, top = Math.floor(y / size) * size
    const painted = tile(left, top, size, 1)
    const cache = new Map([[tileKey({ left, top, size }), painted]])
    const depth = terrainDepth(cache, size)
    const strips = approachDepth(cache, size, x - 1000, y, { cx: -984, cy: 6, w: 32, h: 12 })
    assert.ok(strips.some((base, i) => i % 8 === 6 && base > 6))
    for (let i = 0; i < strips.length; i += 8) {
      assert.ok(strips[i] >= 0 && strips[i] < 32 && strips[i + 1] < 12 && strips[i + 1] + strips[i + 5] > 0)
    }
    const local = approachDepth(cache, size, x, y, { cx: 16, cy: 6, w: 32, h: 12 })
    assert.deepEqual(local, strips)
    const wide = size * 4
    const west = Math.floor(x / wide) * wide, north = Math.floor(y / wide) * wide
    const coarse = tile(west, north, size, 4)
    const area = new Map([[tileKey({ left: west, top: north, size: wide }), coarse]])
    const bands = approachDepth(area, wide, west, north, { cx: 0, cy: 0, w: wide, h: wide })
    assert.ok(bands.length && bands.every((width, i) => i % 8 !== 4 || width === 4))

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
    const view = { x, y, zoom: 1 }
    for (const [paint, radius] of [[paintWizardRange, wizardRadius], [paintWizardTarget, wizardTargetRadius]]) {
      const range = new Canvas(32, 12).getContext('2d')
      const center = { x: x - radius, y: y / projection }
      paint(range, center, view)
      const open = range.getImageData(0, 0, 32, 12).data
      range.clearRect(0, 0, 32, 12)
      paint(range, center, view, depth)
      const clipped = range.getImageData(0, 0, 32, 12).data
      assert.ok(clipped.some((alpha, i) => i % 4 === 3 && alpha))
      assert.ok(open.some((alpha, i) => i % 4 === 3 && alpha && !visible[i]))
      for (let i = 3; i < clipped.length; i += 4) if (!visible[i]) assert.equal(clipped[i], 0)
    }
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
    const site = plan.sites.find(s => s.footprint.radius >= 228 && plan.ridges.some(r =>
      r.rise > 230 && Math.abs(r.x - s.x) < 450 && r.y < s.y && r.y > s.y - 760))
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

test('a peak outside the tile casts a continuous ground shadow without adding depth', async () => {
  const ridge = plan.ridges.find(r => r.seed === 248754736)
  const noise = grain(plan.seed ^ 0x85e2a5)
  const sheet = await sheetImage('terrain-ridges')
  const ctx = new Canvas(sheet.width, sheet.height).getContext('2d')
  ctx.drawImage(sheet, 0, 0)
  const rocks = ctx.getImageData(0, 0, sheet.width, sheet.height)
  for (const step of [32, 8, 2, 1, .5, .25]) {
    const size = Math.max(64, 64 / step)
    function draw(dx, dy, offset) {
      const left = ridge.x + ridge.radius + dx - offset * step
      const top = Math.floor(ridge.y * projection) + dy - offset * step
      const n = size + offset
      const image = ctx.createImageData(n, n)
      image.data.fill(255)
      const shade = terrainShadows(image)
      if (step > fineTerrainStep) paintMountains(image, shade, [ridge], left, top, step, noise, false)
      else {
        const half = n * step / 2
        const local = nearbyRidges([ridge], left + half, top + half, half)
        rockFaces(image, shade, rocks, local, left, top, 1 / step)
      }
      shade.apply()
      ctx.putImageData(image, 0, 0)
      return { data: ctx.getImageData(offset, offset, size, size).data, depth: shade.depth, top }
    }
    const tile = draw(0, 128, 0)
    assert.ok(tile.data.some(v => v < 255), 'shadow at step ' + step)
    assert.ok(tile.depth.every(v => v === -Infinity))
    assert.deepEqual(tile.data, draw(0, 128, 64).data)
    if (step > fineTerrainStep) continue
    // Trace 2:1 light rays through the recessed right ledge and out onto the ground.
    const rim = draw(-64, 28, 0)
    assert.deepEqual(rim.data, draw(-64, 28, 64).data)
    for (let x = 0; x < 8 / step; x++) {
      // The setback, sampled cutout and projected position round independently.
      let end = size
      while (end && rim.depth[(end - 1) * size + x] === -Infinity) end--
      const base = rim.depth[(end - 1) * size + x]
      assert.ok(Math.abs(base - rim.top - end * step) <= 2 * step, 'invisible rock hiding the foreground')
      let k = x
      assert.ok(Number.isFinite(rim.depth[k]))
      for (let y = 1; y <= 14 / step; y++) {
        k += size + 2
        assert.ok(rim.data[k * 4] < 255, 'detached shadow at ' + [step, x, y])
      }
      assert.equal(rim.depth[k], -Infinity)
    }
  }
})
