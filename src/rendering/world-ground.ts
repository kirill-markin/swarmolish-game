import { closeGround } from './close-ground.ts'
import { segmentDepth, segmentIndex, worldHeight, worldWidth } from '../generation/world-grid.ts'
import { materializeWorld, worldSurface, type AtlasPlan, type WorldSurface } from '../generation/world-network.ts'
import { unitInterval } from '../generation/world-relief.ts'
import { groveClearance, groveSpacing, worldTrees } from '../generation/world-trees.ts'
import { firstBattle, worldVersion } from '../generation/opening-level.ts'
import { cacheDistricts, type WorldBattle } from '../generation/world-settlements.ts'
import { projection, type Level } from '../world.ts'
import { packDepth } from './atlas-depth.ts'
import { districtStep, overviewStep, worldTileApron } from './atlas-tiles.ts'
import { grain, paint, tone } from './contour.ts'
import { ash, basaltRim, fissure, lavaColor } from './inferno.ts'
import { treeFrame } from './landscape.ts'
import { canopyTile, groundCenter } from './landscape-layout.ts'
import { sampleTerrain } from './world-samples.ts'
import { paintDetails, paintTrees } from './world-understory.ts'
import { biomeFor } from '../content/biomes.ts'
import { moatGeometry } from '../fort.ts'
import { paintMoat } from './field.ts'
import { paintPlots } from './plots.ts'
import { liquidPainters } from './relief.ts'
import { pixels, random } from './pixels.ts'
import { waterColor } from './relief.ts'
import { bridgeRuns, paintWorldBridges } from './world-bridges.ts'
import { paintMountains } from './world-ridges.ts'

const sea = [0x142f4b, 0x193d58, 0x1e4f6b, 0x236481, 0x287d97, 0x398f9e, 0x55aaa8, 0x87cdc0]
const grass = [0x384323, 0x49612f, 0x608338, 0x79a541, 0x8db748, 0xa5cc53, 0xc3de74]
const forest = [0x263e2b, 0x344c31, 0x416338, 0x57813e, 0x719b43, 0x90ad4a, 0xa4be54]
const desert = [0x604836, 0x886945, 0xaa8954, 0xbd9e62, 0xcdb071, 0xdfc48a, 0xe9d39c]
const moor = [0x37484a, 0x4b615c, 0x59726d, 0x658778, 0x7d9781, 0x99ac93, 0xb5c4a4]
const snow = [0x565971, 0x77809b, 0x99a3b8, 0xb7c4cc, 0xd1d9dd, 0xe6e9e7, 0xf1f1e9]
const sand = [0x74684d, 0x948361, 0xae9a6e, 0xceb582, 0xe5cc98]
const wetBank = [0x3f3c35, 0x625746, 0x867159, 0xa9916e, 0xc5ac86]
const road = [0x6b503c, 0x896847, 0xaa8452, 0xc6a06b, 0xe0b883]
const magma = [0xb83729, 0xf5691e, 0xff932d, 0xffc444, 0xffe786]

function tint(a: number, b: number, mix: number) {
  if (mix <= 0) return a
  if (mix >= 1) return b
  const channel = (shift: number) => {
    const start = a >> shift & 255, end = b >> shift & 255
    return Math.round(start + mix * (end - start)) << shift
  }
  return channel(16) | channel(8) | channel(0)
}

// A few intermediate shades keep the soil in the same palette as the
// sprites. Resolve them once instead of interpolating each layer per pixel.
function shades(palette: number[]) {
  const colors = palette.flatMap((color, i) => [color, tint(color, tone(palette, i + 1), .5)])
  return (light: number) => tone(colors, light * 2 + .5)
}

const grassShade = shades(grass), forestShade = shades(forest)
const ashShade = shades(ash), desertShade = shades(desert)

function treeFrames(world: WorldSurface, west: number, north: number, east: number, south: number,
  districts: readonly WorldBattle[], step: number, version: number) {
  const paths = segmentIndex(districts.flatMap(district => [...district.paths]), groveClearance, groveSpacing)
  const lots = districts.flatMap(district => [...district.lots])
  const distance = (x: number, y: number) => segmentDepth(x, y, paths(x, y))
  const spacing = step <= 8 ? groveSpacing : groveSpacing * 4
  return worldTrees(world, west, north / projection, east, south / projection, lots, distance, spacing, version)
    .filter(({ x, y, growth, variant }) => {
      if (step <= 2) return true
      if (!growth && (step >= 8 || variant < 12)) return false
      return spacing === groveSpacing || world.roadAt(x, y) < -spacing * .87 && world.water.riverAt(x, y) < -spacing * .62
    })
    .map(({ x, y, inferno, pine, variant, growth }) => ({
      x, y: Math.round(y * projection), inferno, growth, ...treeFrame(inferno, pine, variant, growth),
    }))
}

function worldPainter(world: WorldSurface, vegetation: ImageData | undefined,
  bridges: ReturnType<typeof bridgeRuns>, version: number) {
  const noise = grain(world.seed ^ 0x85e2a5)
  const details = new Map<Level, OffscreenCanvas | null>()
  return (left: number, top: number, width: number, height: number, step: number, levels: readonly Level[]) => {
    const districts = levels.map(level => level.terrain!.world!)
    const { canvas, ctx } = pixels(width, height)
    let image = ctx.createImageData(width, height)
    const fine = step <= 2
    const regional = step <= 64
    const cover = fine ? new Uint8Array(width * height) : undefined
    const terrain = sampleTerrain(world, left, top, width, height, step)
    const { read, water, elevation, moisture, temperature, heatMap, fireMap, forest: coverMap, fold, roadMap } = terrain
    const paths = segmentIndex(districts.flatMap(district => [...district.paths]), 14, 32)
    for (let j = 0; j < height; j++) {
      const py = top + j * step, y = py / projection
      for (let i = 0; i < width; i++) {
        const x = left + i * step
        terrain.locate(x, py)
        const z = read(elevation), waterSample = read(water)
        const wet = fine && Math.abs(waterSample) < 9
          ? world.water.wetness(x, y, world.relief.elevation(x, y)) : waterSample
        const roughness = step <= 8 ? .63 * noise(x / 27, py / 20) + .38 * noise(x, py) : 0
        const path = regional && read(roadMap) > -36 ? world.roadAt(x, y) : -Infinity
        let color: number
        if (wet > 0) {
          const north = terrain.northSlope() * step
          const shallow = Math.min(6.1, Math.sqrt(wet) / (z < 0 ? 3.9 : 2.7))
          if (fine) color = waterColor(x, py, wet * .91, north / step, noise)
          else {
            const ripple = step <= 16 ? noise(x / 56, py / 8) * .81 + noise(x / 136, py / 40) * .55 : 0
            color = tone(sea, 2.45 + 5.2 * Math.exp(-wet / (11 + step * .69)) + ripple
              - Math.max(0, -north / step) * .75 - Math.max(0, shallow - 4.2))
          }
        } else {
          const rain = read(moisture), warmth = read(temperature)
          const heat = read(heatMap)
          const fireSample = read(fireMap)
          const fire = fine && heat > .51 && Math.abs(fireSample) < 13 ? world.fire(x, y, heat, wet) : fireSample
          const grove = read(coverMap)
          const brush = fine ? noise(Math.floor(x / 3) / 3, Math.floor(py / 2) / 2) : 0
          const soil = fine ? roughness * .43 + .42 * brush : roughness
          const light = 4.18 + soil + .71 * read(fold) + .43 * noise(x / 81, py / 67)
          const woods = unitInterval(grove * 1.75 + rain * .42)
          const turf = tint(grassShade(light + grove * .55), forestShade(light - 1.02), woods)
          const cold = unitInterval((.23 - warmth) * 3)
          const drift = cold * unitInterval((.22 - warmth + Math.max(0, z - 1450) / 5900) * 3.6)
          const meadow = tint(tint(turf, desertShade(light - .46), unitInterval((.30 - rain) * 3.9)), tone(snow, light + .75), drift)
          const cinder = ashShade(light - 1.88 - grove * 1.78 + noise(x / 39, py / 32) * .46)
          const blend = fine ? Math.round((heat + heat * (1 - heat) * soil * .65) * 14) / 14 : heat
          color = tint(meadow, fine && heat > .74 ? fissure(x, py, noise, cinder) : cinder, blend)
          if (rain > .61 && wet > -29 && z < 470) color = tint(color, tone(moor, light), unitInterval((wet + 29) / 60))
          const footpath = districts.length ? segmentDepth(x, y, paths(x, y)) : -Infinity
          if (fire > 0) {
            if (fine) color = lavaColor(x, py, fire, 1, noise)
            else {
              const flow = noise(x / 128, py / 37) + noise(x / 39, py / 8) * .66
              color = tone(magma, .6 + Math.min(1.7, fire / 13) + flow * 1.37)
            }
          } else if (fire > -Math.min(14, 5 + step)) {
            color = tone(basaltRim, 2.4 + roughness)
          } else if (path > -(fine ? 1 + roughness * 2 : step * .84) || footpath > 0) {
            color = tone(road, 3.68 + roughness - heat * .42 + Math.max(-6, Math.min(0, path - 3)) * .22)
          } else if (wet > -10 - (regional ? Math.min(step, 5) : 0)) {
            const facing = 2 * terrain.northSlope() * step
            const lip = wet > -4 + roughness
            const light = (lip ? 3.2 : 1.6) + Math.max(-1, Math.min(1, facing / (2 * step))) + roughness
            const bank = lip ? tone(sand, light) : tint(tone(sand, light), tone(wetBank, light), unitInterval((z - 30) / 60))
            color = tint(color, bank, unitInterval((wet + 11) / 6))
          } else if (cover && path < -4 && footpath < -2) {
            if (heat > .55) cover[j * width + i] = 2
            else if (rain > .27 && warmth > .2) cover[j * width + i] = 1
            else if (noise(x / 45, py / 37) > .3) cover[j * width + i] = 3
          }
        }
        paint(image, i, j, color)
      }
    }
    if (cover) paintDetails(image, cover, left, top, step, world.seed, noise)
    let composite = false
    function groundLayer() {
      if (!composite) ctx.putImageData(image, 0, 0)
      composite = true
      return ctx
    }
    paintWorldBridges(groundLayer, bridges, left, top, width, height, step)
    for (const level of levels) {
      if (!details.has(level)) {
        // Each layer covers a whole battlefield. Keep only the nearest few per worker.
        if (details.size >= 3) details.delete(details.keys().next().value!)
        details.set(level, decoration(level) ?? null)
      }
      const layer = details.get(level)
      if (!layer) continue
      const { x, y } = level.terrain!.world!.origin
      const dx = x - layer.width / 2 - left, dy = Math.round(y * projection) - layer.height / 2 - top
      if (dx >= width * step || dy >= height * step || dx <= -layer.width || dy <= -layer.height) continue
      groundLayer().drawImage(layer, dx / step, dy / step, layer.width / step, layer.height / step)
    }
    if (composite) image = ctx.getImageData(0, 0, width, height)
    const { columns, depth } = paintMountains(image, step <= 256 ? world.ridges : [], left, top, step, noise, !vegetation)
    // The distant atlas uses one symbol per stand. Individual crowns keep
    // their physical size across every regional and playable zoom.
    const scale = step <= 8 ? 1 : 3.5
    const pad = canopyTile.height * scale
    const sprites = step > 32 ? [] : treeFrames(world, left - pad / 2, top - pad / 4,
      left + width * step + pad / 2, top + height * step + pad, districts, step, version)
    paintTrees(image, sprites, vegetation, depth, left, top, step, scale)
    ctx.putImageData(image, 0, 0)
    return { canvas, columns, sprites, depth }
  }
}

function tileMask(size: number) {
  const { canvas, ctx } = pixels(size, size)
  const mask = ctx.createImageData(size, size)
  // Round the exposed corners, but leave the whole unpadded square opaque.
  const radius = worldTileApron
  const distance = (x: number) => Math.min(x, size - 1 - x)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = distance(x), dy = distance(y)
      let alpha = 1
      if (dx < radius || dy < radius) {
        const edge = radius - Math.hypot(Math.max(0, radius - dx), Math.max(0, radius - dy))
        const wave = .16 * Math.sin(x / 13 + y / 23) + .09 * Math.sin(y / 8 - x / 7) + .05 * Math.sin((x + y) / 3)
        const a = unitInterval((edge / radius - .15 - wave * .5) / .7)
        alpha = a * a * (3 - 2 * a)
      }
      mask.data[(y * size + x) * 4 + 3] = 255 * alpha
    }
  }
  ctx.putImageData(mask, 0, 0)
  return canvas
}

function decoration(level: Level) {
  const { fort, seed, race, biome } = level
  const moat = fort && moatGeometry(fort, level.buildings[fort.keep])
  const plots = level.terrain!.plots ?? []
  if (!moat && !plots.length) return
  const { cx, cy } = groundCenter(level)
  const view = { cx, cy, w: 2 * cx, h: 2 * cy }
  const brush = pixels(view.w, view.h)
  paintPlots(brush, view, plots, race, random(seed ^ 0x16b92d51))
  if (moat) paintMoat(brush, view, moat, random(seed), grain(seed), liquidPainters[biomeFor(biome).battleArt.liquid])
  return brush.canvas
}

// The capital and the large landforms are known before drainage and roads finish.
export function* paintAtlasSketch(seed: number) {
  const level = firstBattle(seed)
  const opening = level.terrain!.world!
  const world = worldSurface(seed, opening.roads, [], opening.water, [])
  const paint = worldPainter(world, undefined, [], worldVersion)
  for (const step of [16, 1024]) {
    const { canvas } = paint(-96 * step, -56 * step, 192, 112, step, [level])
    yield { bitmap: canvas.transferToImageBitmap(), step }
  }
}

export function paintWorldAtlas(plan: AtlasPlan, sheet: ImageData) {
  const world = materializeWorld(plan)
  const district = cacheDistricts(world)
  const paintTile = worldPainter(world, sheet, bridgeRuns(world.roads.flatMap(road => road.pieces)), worldVersion)

  // At these scales a sample can skip an entire river or road. Trace their centerlines instead.
  function distant(left: number, top: number, width: number, height: number, step: number) {
    const { canvas } = paintTile(left, top, width, height, step, [])
    const ctx = canvas.getContext('2d')!
    ctx.save()
    ctx.translate(-left / step, -top / step)
    ctx.scale(1 / step, projection / step)
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.beginPath()
    for (const { a, b } of plan.drainage.rivers) {
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
    }
    ctx.lineWidth = step * .9
    ctx.strokeStyle = '#287d97'
    ctx.stroke()
    ctx.beginPath()
    for (const { points } of plan.roads) {
      ctx.moveTo(points[0].x, points[0].y)
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
    }
    ctx.lineWidth = step * .65
    ctx.strokeStyle = '#c6a06b'
    ctx.stroke()
    ctx.restore()
    return canvas
  }

  function overview() {
    const w = Math.ceil(worldWidth / (2 * overviewStep))
    const h = Math.ceil(worldHeight * projection / (2 * overviewStep))
    return distant(-w * overviewStep, -h * overviewStep, 2 * w, 2 * h, overviewStep)
  }

  const masks = new Map<number, OffscreenCanvas>()
  function tile(left: number, top: number, resolution: number, step: number) {
    const size = resolution * step
    const sites = step > districtStep ? [] : plan.sites.filter(site =>
      site.x > left - 900 && site.x < left + size + 900 && site.y * projection > top - 800 && site.y * projection < top + size + 800)
    const levels = sites.map(district)
    const sample = Math.max(1, step)
    const native = size / sample
    const pad = worldTileApron * sample
    const width = native + 2 * worldTileApron
    const { canvas: painted, depth } = step > 64
      ? { canvas: distant(left - pad, top - pad, width, width, step), depth: undefined }
      : paintTile(left - pad, top - pad, width, width, sample, levels)
    const canvas = step < 1 ? closeGround(painted, left, top, 1 / step) : painted
    let mask = masks.get(canvas.width)
    if (!mask) {
      mask = tileMask(canvas.width)
      masks.set(canvas.width, mask)
    }
    const ctx = canvas.getContext('2d')!
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(mask, 0, 0)
    // Send only the structures from the district that supplied this tile's paths and moat.
    const settlements = levels.flatMap((level, i) => {
      const { id, x, y } = sites[i]
      const { cx, cy } = groundCenter(level)
      const row = Math.round(y * projection)
      if (x + cx < left - pad || x - cx > left + size + pad || row + cy < top - pad || row - cy > top + size + pad) return []
      const { race, buildings, towers, fort } = level
      return [{ id, x, y, race, buildings, towers, fort }]
    })
    return { canvas, settlements, depth: depth && step <= districtStep ? packDepth(depth, top, native) : undefined }
  }
  return { tile, overview }
}

export function worldBattleGround(level: Level) {
  const district = level.terrain!.world!
  const world = worldSurface(district.seed, district.roads, district.ridges, district.water, district.towns)
  const { x, y } = district.origin
  const { cx, cy } = groundCenter(level)
  const groundY = Math.round(y * projection)
  const paintBattle = worldPainter(world, undefined, bridgeRuns(district.roads), level.version)
  const { canvas, columns, sprites } = paintBattle(x - cx, groundY - cy, 2 * cx, 2 * cy, 1, [level])
  const landmarks = sprites.map(tree => ({ ...tree, x: tree.x - x, y: tree.y - groundY }))
  return { canvas, columns, landmarks, mountains: undefined }
}
