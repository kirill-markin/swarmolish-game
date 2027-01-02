import assert from 'node:assert/strict'
import test from 'node:test'
import { Canvas } from '@napi-rs/canvas'
import { ground } from '../src/content/ground.ts'
import { soundscape } from '../src/generation/soundscape.ts'
import { hitBy, hitByAny, validScars } from '../src/generation/scars.ts'
import { meteorShower } from '../src/meteor-shower.ts'
import { impactTerrain } from '../src/generation/impact-terrain.ts'
import { maxTownCapacity, townCapacity } from '../src/generation/town.ts'
import { wizardRefuge } from '../src/generation/wizard-route.ts'
import { atlasPlan, materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { approachGround, openCountryGround, wizardGround, worldDistrict } from '../src/generation/world-settlements.ts'
import { overviewStep, worldTileApron } from '../src/rendering/atlas-tiles.ts'
import { canopyWidth, landscapeHeight, paintLandmarks } from '../src/rendering/landscape.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { paintWorldAtlas } from '../src/rendering/world-ground.ts'
import { cellAt, walkable } from '../src/terrain.ts'
import { projection } from '../src/world.ts'

test('Armageddon leaves gaps inside both its single and salvo targeting circles', () => {
  const center = { x: 1500, y: -280 }
  for (const radius of [450, 270]) {
    const impacts = meteorShower(center, radius)
    assert.equal(impacts.length, 16)
    assert.ok(validScars(impacts))
    assert.ok(impacts.every(p => Math.hypot(p.x - center.x, p.y - center.y) + p.radius <= radius))
    assert.ok(hitByAny(impacts, center.x, center.y))
    assert.ok(!hitByAny(impacts, center.x + radius * .6, center.y + radius * .6))
  }
})

test('legacy lakes constrain growth while new lakes reserve the same shore before and after rebuilding', () => {
  const farm = { id: 2, x: 0, y: 0, kind: 'Farmstead', footprint: { scale: 'farm', radius: 96 }, potential: 64 }
  const lake = { x: 700, y: 0, radius: 400, spell: 'moonfall' }
  const old = { ...farm }
  assert.ok(impactTerrain([old], [lake]).at(400, 0, 0))
  assert.equal(townCapacity(old), 2)
  const fresh = { ...lake, reserveGrowth: true }
  const previous = { ...farm, capitalPotential: 128 }
  const expanded = { ...previous }
  assert.ok(impactTerrain([previous], [fresh]).at(600, 0, 0))
  assert.equal(maxTownCapacity(previous), 64)
  assert.equal(impactTerrain([expanded], [{ ...lake, reserveGrowth: 2 }]).at(600, 0, 0), undefined)
  assert.equal(maxTownCapacity(expanded), 128)
  const town = { id: farm.id, race: 'humans', level: 64 }
  for (const site of [farm, { ...farm, town }]) {
    const terrain = impactTerrain([site], [fresh])
    assert.equal(townCapacity(site), 64)
    assert.equal(terrain.at(400, 0, 0), undefined)
    assert.ok(terrain.at(600, 0, 0))
  }
})

function landmarkSheet(t) {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  t.after(() => { globalThis.OffscreenCanvas = previous })
  const groves = pixels(canopyWidth, landscapeHeight)
  paintLandmarks(groves, 0)
  return groves.ctx.getImageData(0, 0, canopyWidth, landscapeHeight)
}

test('Armageddon paints each landing in order and restores the same terrain and depth at both scales', t => {
  const sheet = landmarkSheet(t)
  const plan = atlasPlan(planWorld(417, 5))
  const atlas = paintWorldAtlas(plan, sheet)
  const scars = meteorShower({ x: 2106, y: -7194 }, 450)
  const left = 1952, top = -3744
  function tile(map, step) {
    const { canvas, depth } = map.tile(left, top, 256, step)
    return { color: canvas.getContext('2d').getImageData(worldTileApron, worldTileApron, 256, 256).data, depth }
  }
  // The first hit removes a pine. Its crown and the second landing share this native tile.
  const index = ({ x, y }) => (Math.round(y * projection) - top) * 256 + Math.round(x) - left
  const pine = index({ x: 2100, y: -7292 }), next = index(scars[1])
  const pixel = (frame, i) => frame.color.subarray(i * 4, i * 4 + 4)
  const before = tile(atlas, 1)
  atlas.scars([scars[0]])
  const first = tile(atlas, 1)
  assert.notDeepEqual(pixel(first, pine), pixel(before, pine))
  assert.ok(before.depth[pine] > 0 && first.depth[pine] < 0)
  assert.deepEqual(pixel(first, next), pixel(before, next))
  atlas.scars([scars[1]])
  assert.notDeepEqual(pixel(tile(atlas, 1), next), pixel(before, next))
  for (const scar of scars.slice(2)) atlas.scars([scar])
  const restored = paintWorldAtlas({ ...plan, scars }, sheet)
  assert.deepEqual(tile(atlas, 1), tile(restored, 1))
  assert.deepEqual(tile(atlas, 4), tile(restored, 4))
})

test('Moonfall cuts roads, submerges three sites and persists at every zoom without flooding neighboring towns', t => {
  const image = landmarkSheet(t)
  const plan = planWorld(417, 5)
  const cast = { spell: 'moonfall', x: 0, y: 0, radius: 1825 }
  const world = materializeWorld(plan)
  const move = wizardRefuge(world, undefined, { x: 0, y: 0 }, cast)
  let result
  do { result = move.next() } while (!result.done)
  const [refuge] = result.value
  assert.ok(!hitBy(cast, refuge.x, refuge.y))
  const summon = openCountryGround(world, undefined)
  const neighbor = plan.sites.find(s => s.id === 108100)
  const district = worldDistrict(world, neighbor)
  const before = approachGround(world, neighbor, district)
  const submerged = p => Math.hypot(p.x + neighbor.x, p.y + neighbor.y) < 1500
  assert.ok(before.terrain.trail.some(submerged))
  const listeningArea = { x: 0, y: 0, width: 400, height: 300 }
  const { left, top } = world.relief.grid
  assert.equal(soundscape(world, { ...listeningArea, x: left, y: top }).sea, 1)
  assert.ok(soundscape(world, listeningArea).forest > .5)
  world.impacts.add(cast)
  const islands = world.impacts.crop(-1825, -1825, 1825, 1825)[0].islands
  assert.equal(islands.length, 2)
  assert.equal(soundscape(world, listeningArea).water, 1)
  assert.equal(world.impacts.lost.size, 3)
  assert.ok(!world.impacts.lost.has(neighbor.id))
  assert.ok(walkable(wizardGround(world, undefined)(refuge.x, refuge.y)))
  assert.equal(summon(0, 0, 5), false)
  const after = approachGround(world, neighbor, district)
  assert.ok(!after.terrain.trail.some(submerged))
  const wetCell = cellAt(after, -1100 - neighbor.x, 720 - neighbor.y)
  assert.equal(after.terrain.cells[wetCell], ground.water)

  const scars = JSON.parse(JSON.stringify([cast]))
  assert.ok(validScars(scars))
  assert.ok(!validScars([{ ...cast, radius: -1 }]))
  const restored = materializeWorld({ ...plan, scars })
  assert.equal(wizardGround(restored, undefined)(-1100, 720), ground.water)
  assert.deepEqual(restored.impacts.lost, world.impacts.lost)
  assert.deepEqual(restored.impacts.crop(-1825, -1825, 1825, 1825)[0].islands, islands)
  const atlas = paintWorldAtlas({ ...atlasPlan(plan), scars }, image)
  function blue(canvas, x, y) {
    const [red, , blue] = canvas.getContext('2d').getImageData(x, y, 1, 1).data
    return blue > red + 20
  }
  const overview = atlas.overview()
  assert.ok(blue(overview, overview.width / 2 - atlas.center.x / overviewStep, overview.height / 2 - atlas.center.y / overviewStep))
  for (const step of [.25, 1, 8]) {
    const { canvas, settlements } = atlas.tile(0, 0, 256, step)
    assert.ok(blue(canvas, worldTileApron, worldTileApron))
    assert.ok(!settlements.some(s => restored.impacts.lost.has(s.id)))
  }

  const crater = { spell: 'cataclysm', x: 0, y: 0, radius: 850 }
  atlas.scars([crater])
  restored.impacts.add(crater)
  assert.equal(soundscape(restored, listeningArea).inferno, 1)
  assert.equal(blue(atlas.tile(0, 0, 256, 1).canvas, worldTileApron, worldTileApron), false)
  assert.ok(openCountryGround(restored, undefined)(0, 0, 5))
  assert.equal(wizardGround(restored, undefined)(0, 0), ground.ash)
})

test('a shoreline preserves the crown and depth of a dry pine until a second strike reaches its root', t => {
  const sheet = landmarkSheet(t)
  const plan = atlasPlan(planWorld(417, 5))
  const atlas = paintWorldAtlas(plan, sheet)
  const lake = { spell: 'moonfall', x: 2106, y: -7714, radius: 525, destroyed: [] }
  // The pine stands at (2106, -7194). Its crown projects over water 98 ground units farther north.
  assert.ok(!hitBy(lake, 2106, -7194) && hitBy(lake, 2100, -7292))
  function crown(map) {
    const { canvas, depth } = map.tile(2068, -3678, 64, 1)
    const p = worldTileApron + 32
    return { color: canvas.getContext('2d').getImageData(p, p, 1, 1).data, depth: depth?.[32 * 64 + 32] }
  }
  const pine = crown(atlas)
  assert.ok(pine.depth > 0)
  atlas.scars([lake])
  assert.deepEqual(crown(atlas), pine)
  assert.deepEqual(crown(paintWorldAtlas({ ...plan, scars: [lake] }, sheet)), pine)
  atlas.scars([{ ...lake, y: -7594 }])
  const water = crown(atlas)
  assert.ok(!(water.depth > 0) && water.color[2] > water.color[1])
})
