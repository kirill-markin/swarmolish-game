import { ambientPatches, type Channel, type Tuft } from './ambient-patches.ts'
import { impactAt, type Footprint } from '../generation/impact-terrain.ts'
import type { Town } from '../kingdom.ts'
import { impactFringe, type Scar } from '../generation/scars.ts'
import { lastCoveringImpact, paintImpacts } from './impact-ground.ts'
import { terrainShadows } from './grove-shadows.ts'
import { groveKey, paintInspection, patches, type Inspection, type Pages } from './inspection.ts'
import { nearbyRidges, rockFaces } from './rock-sprites.ts'
import { closeMoat, moatInView } from './inspection-moat.ts'
import { paintGroundRelief, reliefSite } from './ground-relief.ts'
import { groundAccents } from './ground-accents.ts'
import { surface, surfaceGrid, surfacePainter } from './surface.ts'
import { closeGround } from './close-ground.ts'
import type { WorldLayout } from '../generation/campaign-base.ts'
import { segmentDepth, segmentIndex } from '../generation/world-grid.ts'
import { materializeWorld, worldSurface, type AtlasPlan, type WorldSurface } from '../generation/world-network.ts'
import { districtBounds } from '../generation/settlement-size.ts'
import { unitInterval } from '../generation/world-relief.ts'
import { groveClearance, groveSpacing, worldTrees, type GroveCrop } from '../generation/world-trees.ts'
import { firstBattle, worldVersion } from '../generation/opening-level.ts'
import { applyTown, atlasDistricts, atlasNetworks, cacheDistricts, districtGrove, type StreetNetwork, type WorldBattle } from '../generation/world-settlements.ts'
import { projection, type Level } from '../world.ts'
import { packDepth } from './atlas-depth.ts'
import { districtStep, fineTerrainStep, overviewStep, worldTileApron } from './atlas-tiles.ts'
import { grain, paint, tone, type Grain } from './contour.ts'
import { ashThreshold, landNoise, landPatch, scorch } from '../generation/biome-surface.ts'
import { ash, basaltRim, lavaColor } from './inferno.ts'
import { treeFrame } from './landscape.ts'
import { canopyTile, groundCenter, groveExtent } from './landscape-layout.ts'
import { oceanPainter, outerOcean } from './ocean.ts'
import { rowGrain, sampleTerrain, terrainScratch } from './world-samples.ts'
import { paintDetails, paintTrees, verge, type Tree } from './world-understory.ts'
import { biomeFor } from '../content/biomes.ts'
import { settlementMoat } from '../city-moat.ts'
import { paintMoat } from './field.ts'
import { paintPropGround } from './prop-ground.ts'
import { paintSanctums } from './sanctum.ts'
import { paintPlots } from './plots.ts'
import { liquidPainters } from './relief.ts'
import { brushes, pixels, random } from './pixels.ts'
import { bridgeRuns, paintWorldBridges } from './world-bridges.ts'
import { legacyOpening, openingRoads, outsideRoadBounds, regionalLines, savedRoadBounds, type RoadCut } from '../generation/settlement-roads.ts'
import { districtRoads, recordedBounds, roadColor } from './road-surface.ts'
import { paintMountains } from './world-ridges.ts'

const grass = [0x384323, 0x49612f, 0x608338, 0x79a541, 0x8db748, 0xa5cc53, 0xc3de74]
const forest = [0x263e2b, 0x344c31, 0x416338, 0x57813e, 0x719b43, 0x90ad4a, 0xa4be54]
const desert = [0x604836, 0x886945, 0xaa8954, 0xbd9e62, 0xcdb071, 0xdfc48a, 0xe9d39c]
const moor = [0x37484a, 0x4b615c, 0x59726d, 0x658778, 0x7d9781, 0x99ac93, 0xb5c4a4]
const snow = [0x565971, 0x77809b, 0x99a3b8, 0xb7c4cc, 0xd1d9dd, 0xe6e9e7, 0xf1f1e9]
const sand = [0x74684d, 0x948361, 0xae9a6e, 0xceb582, 0xe5cc98]
const wetBank = [0x3f3c35, 0x625746, 0x867159, 0xa9916e, 0xc5ac86]
const straw = [0x514b2d, 0x696537, 0x86813e, 0x9b994c, 0xb6b35a, 0xcac469, 0xdfd78b]
const loam = [0x523b38, 0x714939, 0x8c5c41, 0x9e7048, 0xb18554, 0xc89b63, 0xd7b67f]
const soot = [0x4d303d, 0x623843, 0x713e4b, 0x82464f, 0x8d5050]
const magma = [0xb83729, 0xf5691e, 0xff932d, 0xffc444, 0xffe786]

function halfTone(a: number, b: number) {
  const channel = (shift: number) => {
    const start = a >> shift & 255, end = b >> shift & 255
    return Math.round((start + end) / 2) << shift
  }
  return channel(16) | channel(8) | channel(0)
}

// A few intermediate shades keep the soil in the same palette as the
// sprites. Resolve them once instead of interpolating each layer per pixel.
function shades(palette: number[]) {
  const colors = palette.flatMap((color, i) => [color, halfTone(color, tone(palette, i + 1))])
  return (light: number) => tone(colors, light * 2 + .5)
}

const grassShade = shades(grass), forestShade = shades(forest)
const ashShade = shades(ash), sootShade = shades(soot), desertShade = shades(desert)
const strawShade = shades(straw), loamShade = shades(loam)
const vergeColor = (detail: number, light: number) => detail === 2 ? sootShade(light - 1.8) : loamShade(light + .4)

// Allow for the road verge and the half-diagonal of the projected terrain sampling grid.
const shoreFreedom = (road: number) => unitInterval((-road - 26) / 10)

// Warp the sample in ground units so a shallow shore moves no farther than a steep one.
function shorePoint(x: number, y: number, strength: number, road: number, noise: Grain) {
  const reach = 7 * strength * shoreFreedom(road)
  if (!reach) return { x, y }
  const dx = .68 * noise(x / 17, y / 17) + .32 * noise(x / 6, y / 6)
  const dy = .68 * noise(x / 17 + 73, y / 17 - 21) + .32 * noise(x / 6 - 35, y / 6)
  return { x: x + reach * dx, y: y + reach * dy }
}

function bankWidth(x: number, y: number, noise: Grain) {
  const wear = .7 * noise(x / 27 - 8, y / 27) + .34 * noise(x / 10, y / 10 + 37) + .16 * noise(x / 4, y / 4)
  return 1.5 + 6 * unitInterval(.47 + wear)
}

type Features = Pick<WorldBattle, 'lots' | 'paths'>

function treeFrames(world: WorldSurface, west: number, north: number, east: number, south: number,
  districts: readonly Features[], levels: readonly Level[], step: number, crop: GroveCrop | undefined, routes: WorldSurface['roadAt'] | undefined) {
  const paths = segmentIndex(districts.flatMap(district => district.paths), groveClearance, groveSpacing)
  const lots = districts.flatMap(district => district.lots)
  const distance = routes ?? ((x: number, y: number) => segmentDepth(x, y, paths(x, y)))
  const spacing = step <= 8 ? groveSpacing : groveSpacing * 4
  const trees: Tree[] = worldTrees(world, west, north / projection, east, south / projection, lots, distance, spacing, worldVersion, crop)
    .filter(({ x, y, growth, variant, clearing }) => {
      if (step <= districtStep) return true
      if (clearing && step >= 8) return variant >= 22
      if (!growth) return false
      return spacing === groveSpacing || world.roadAt(x, y) < -spacing * .87 && world.water.riverAt(x, y) < -spacing * .62
    })
    .map(({ x, y, inferno, pine, variant, growth }) => {
      const species = inferno ? 'basalt' : pine ? 'pine' : 'oak'
      return { x, y: y * projection, species, variant, growth, ...treeFrame(species, variant, growth) }
    })
  for (const level of levels) {
    const { origin, ornaments } = level.terrain!.world!
    for (const item of ornaments ?? []) {
      const x = origin.x + item.x, y = (origin.y + item.y) * projection
      if (x < west || x >= east || y < north || y >= south) continue
      const { species, variant } = item
      trees.push({ x, y, species, variant, growth: 0, ...treeFrame(species, variant, 0) })
    }
  }
  return trees
}

function worldPainter(world: WorldSurface, vegetation: ImageData | undefined,
  bridges: ReturnType<typeof bridgeRuns>, crop: GroveCrop | undefined, battleRoads?: WorldBattle['roads']) {
  const noise = landNoise(world.seed)
  const ocean = oceanPainter(world.relief, noise)
  const scratch = terrainScratch()
  const decorations = new Map<Level, OffscreenCanvas | null>()
  function terrainTile(left: number, top: number, width: number, height: number, spacing: number,
    levels: readonly Level[], nearby?: ReturnType<typeof atlasDistricts>, routes?: readonly StreetNetwork[], areas?: readonly Footprint[]) {
    const step = Math.max(1, spacing)
    const roughGrain = rowGrain(noise, step), brushGrain = rowGrain(noise, step)
    const broadGrain = rowGrain(noise, step), patchGrain = rowGrain(noise, step), flecks = rowGrain(noise, step)
    const districts = levels.map(level => level.terrain!.world!)
    const { canvas, ctx } = pixels(width, height)
    let image = ctx.createImageData(width, height)
    const rgba = image.data
    const fine = step <= fineTerrainStep
    const regional = step <= 64
    const cover = step <= districtStep ? new Uint8Array(width * height) : undefined
    const relief = cover && new Uint8Array(width * height)
    const network = districtRoads(world, districts, left, top, width * step, height * step,
      battleRoads, routes ?? nearby?.map(d => d.network))
    const refine = spacing < 1 ? {
      grid: surfaceGrid(width * height), road: new Uint8Array(width * height),
      verge: new Uint32Array(width * height),
    } : undefined
    const findRoad = network?.findRoad ?? world.findRoad
    const roadDepth = network?.roadAt ?? world.roadAt
    // Inspection still reads edge samples in finish(). Keep the oversized one-off overview private too.
    const terrain = sampleTerrain(world, left, top, width, height, step, roadDepth,
      refine || areas?.length || step >= overviewStep ? undefined : scratch)
    const { read, water, elevation, moisture, temperature, heatMap, fireMap, forest: coverMap, fold, roadMap } = terrain
    const grid = refine?.grid
    const bankLimit = -10 - (regional ? Math.min(step, 5) : 0)
    const roughAt = (x: number, py: number) => step <= 8 ? .63 * roughGrain(x / 27, py / 20) + .38 * noise(x, py) : 0
    const basaltAt = (x: number, y: number, roughness: number) =>
      tone(basaltRim, 2.4 + roughness + (fine ? noise(x / 5, y / 5) : 0))

    function lakeAt(x: number, y: number, z: number, waterSample: number) {
      return step <= districtStep && z > 0 && waterSample > -14 && waterSample < 9
        ? unitInterval(Math.min(z, -world.water.riverAt(x, y)) / 24) : 0
    }

    function rimAt(x: number, y: number, fire: number, roadSample: number) {
      let rim = Math.min(14, 5 + step)
      if (step <= districtStep && fire <= 0 && fire > -10 && roadSample < -26) {
        const width = bankWidth(x, y, noise) * terrain.bankScale(fireMap)
        rim += shoreFreedom(roadSample) * (width - rim)
      }
      return rim
    }

    function bankAt(x: number, y: number, z: number, wet: number, lake: number, roughness: number, patch: number) {
      const scale = lake ? 1 + lake * (terrain.bankScale(water) - 1) : 1
      // Keep even the widest beach inside bankLimit so the cutoff never flattens it.
      const beach = 8 - patch * 1.5 - roughness
      const width = lake ? beach + lake * (bankWidth(x, y, noise) - beach) : beach
      if (wet <= -width * scale) return
      const facing = Math.max(-1, Math.min(1, terrain.northSlope()))
      const lip = wet > scale * (-4 + roughness + lake * (1 + 2.5 * noise(x / 19, y / 19 - 8)))
      const bank = lip || z + patch * 48 < 60 ? sand : wetBank
      return { material: bank === sand ? surface.sand : surface.bank, color: tone(bank, (lip ? 3.2 : 1.6) + facing + roughness) }
    }

    function landAt(x: number, py: number, z: number, wet: number, heat: number, roughness: number) {
      const rain = read(moisture), warmth = read(temperature), grove = read(coverMap)
      const brush = fine ? brushGrain(x / 9, py / 4) : 0
      const soil = fine ? roughness * .43 + .42 * brush : roughness
      // Climate chooses a family of materials. Nested islands break up its
      // boundary without introducing intermediate colors between biomes.
      const broad = broadGrain(x / 133, py / 96)
      const patch = landPatch(x, py, broad, brush, patchGrain, flecks, fine ? noise : undefined)
      const light = 4.05 + soil * .78 + .62 * read(fold) + .35 * broad
      const cold = unitInterval((.23 - warmth) * 3)
      const drift = cold * unitInterval((.22 - warmth + Math.max(0, z - 1450) / 5900) * 3.6)
      const scorched = scorch(heat, patch)
      const dry = (.34 - rain) * 3.7 + patch * .52
      const woods = grove * .91 + rain * .35 - patch * .83
      const fringe = patch - .45 * broad + .1 * brush
      let color: number
      let material: number = surface.meadow
      let detail = 1
      if (scorched > ashThreshold) {
        material = surface.ash
        color = (patch < -.17 ? sootShade : ashShade)(light - 1.88 - grove * 1.2)
        detail = 2
      } else if (scorched > .43) {
        material = surface.loam
        color = loamShade(light - .75)
        detail = 3
      } else if (drift - cold * patch * .43 > .42) {
        material = surface.snow
        color = tone(snow, light + .75)
        detail = 0
      } else if (dry > .47) {
        material = dry > 1 ? surface.loam : surface.desert
        color = dry > 1 ? loamShade(light) : desertShade(light - .46)
        detail = 3
      } else if (wet > -19 + 12 * patch && rain > .61 + .008 * fringe && z < 470 - 32 * fringe) {
        material = surface.marsh
        color = tone(moor, light)
      } else if (scorched > .27 || dry > .18) {
        material = surface.straw
        color = strawShade(light)
      } else if (woods > .62) {
        material = surface.forest
        color = forestShade(light + .15)
      } else {
        color = grassShade(light + (woods > .19 ? -.36 : .14))
      }
      return { material, color, detail, light, soil, broad, brush, patch }
    }

    function edgeAt(x: number, py: number, wet: number, fire: number) {
      terrain.locate(x, py)
      const y = py / projection
      const roughness = roughAt(x, py)
      if (fire > -rimAt(x, y, fire, read(roadMap))) return { material: surface.basalt, color: basaltAt(x, y, roughness) }
      const z = read(elevation)
      const land = landAt(x, py, z, wet, read(heatMap), roughness)
      if (wet <= bankLimit) return land
      return bankAt(x, y, z, wet, lakeAt(x, y, z, read(water)), roughness, land.patch) ?? land
    }

    for (let j = 0; j < height; j++) {
      const py = top + j * step, y = py / projection
      for (let i = 0; i < width; i++) {
        const x = left + i * step
        terrain.locate(x, py)
        const z = read(elevation), waterSample = read(water)
        const lake = lakeAt(x, y, z, waterSample)
        let wet = waterSample
        if (fine && Math.abs(waterSample) < 9) {
          const p = shorePoint(x, y, lake * unitInterval((9 - Math.abs(waterSample)) / 5), read(roadMap), noise)
          wet = world.water.wetness(p.x, p.y, world.relief.elevation(p.x, p.y))
        }
        let color: number
        const k = j * width + i
        if (grid) grid.wet[k] = wet
        if (wet > 0) {
          const slope = terrain.northSlope()
          if (grid) {
            grid.kind[k] = surface.water
            grid.slope[k] = slope
            grid.elevation[k] = z
          }
          color = ocean(x, py, z, wet, slope, step)
        } else {
          const roughness = roughAt(x, py)
          const heat = read(heatMap)
          const fireSample = read(fireMap)
          const roadSample = regional ? read(roadMap) : -Infinity
          let fire = fireSample
          if (fine && heat > .51 && Math.abs(fireSample) < 13) {
            const p = shorePoint(x, y, unitInterval((13 - Math.abs(fireSample)) / 7), roadSample, noise)
            fire = world.fire(p.x, p.y, heat, wet)
          }
          if (grid) grid.fire[k] = fire
          if (fire > -rimAt(x, y, fire, roadSample)) {
            if (grid) grid.kind[k] = fire > 0 ? surface.lava : surface.basalt
            if (fire <= 0) color = basaltAt(x, y, roughness)
            else if (fine) color = lavaColor(x, py, fire, 1, noise)
            else {
              const flow = noise(x / 128, py / 37) + noise(x / 39, py / 8) * .66
              color = tone(magma, .6 + Math.min(1.7, fire / 13) + flow * 1.37)
            }
            paint(image, i, j, color)
            rgba[k * 4 + 3] = 255
            continue
          }
          const ground = landAt(x, py, z, wet, heat, roughness)
          const { detail, light, soil, broad, brush } = ground
          let material = ground.material
          color = ground.color
          const nearRoad = roadSample > -36
          if (refine && nearRoad && roadDepth(x, y) > -11) {
            refine.road[k] = 1
            refine.verge[k] = vergeColor(detail, light)
          }
          const road = nearRoad && !refine
            ? roadColor(x, y, py, step, findRoad(x, y), network?.footpath(x, y) ?? -Infinity, soil, broad, noise) : undefined
          if (road === 'verge') {
            if (soil + brush * .4 > .18) color = vergeColor(detail, light)
            if (cover && detail) cover[j * width + i] = detail | verge
          } else if (road !== undefined) {
            color = road
          } else if (wet > bankLimit) {
            const bank = bankAt(x, y, z, wet, lake, roughness, ground.patch)
            if (bank) {
              color = bank.color
              material = bank.material
            }
          } else if (cover && relief) {
            cover[k] = detail
            if (!refine?.road[k]) {
              if (material === surface.ash && heat > .74) relief[k] = surface.ash
              else if (material === surface.meadow) relief[k] = surface.meadow
              else if (material === surface.desert || material === surface.straw || material === surface.loam) relief[k] = surface.desert
            }
          }
          if (grid) {
            grid.kind[k] = material
            if (cover && material !== surface.forest && material !== surface.meadow) cover[k] = 0
          }
        }
        rgba[k * 4] = color >> 16
        rgba[k * 4 + 1] = color >> 8 & 255
        rgba[k * 4 + 2] = color & 255
        rgba[k * 4 + 3] = 255
      }
    }
    const meadow = !!refine && !!cover?.includes(1)
    function finish(detail?: Inspection) {
      const tufts: Tuft[] = []
      const channels: Channel[] = []
      const inspection = refine ? detail : undefined
      const stride = width
      if (cover && !inspection) paintDetails(image, cover, left, top, step, world.seed, noise)
      function sculpt(target: ImageData, x: number, y: number, spacing: number) {
        if (!relief) return
        const scale = spacing / step
        const margin = worldTileApron * (1 - scale)
        paintGroundRelief(target, x, y, spacing, world.seed, noise, (x, y) => reliefSite(world, x, y),
          (i, j) => relief[(Math.floor(j * scale) + margin) * stride + Math.floor(i * scale) + margin])
      }
      if (!refine) sculpt(image, left, top, step)
      let composite = false
      function groundLayer() {
        if (!composite) ctx.putImageData(image, 0, 0)
        composite = true
        return ctx
      }
      function paintLayers(layerContext: typeof groundLayer, left: number, top: number, width: number, height: number, step: number) {
        if (inspection && cover && refine && meadow)
          patches(layerContext(), inspection.pages.get('meadow-' + 1 / step)!, left, top, 1 / step, cover, refine.road, stride, world.seed, noise, tufts)
        if (inspection && refine) {
          const margin = worldTileApron * (1 - step)
          groundAccents(layerContext(), left, top, 1 / step, world.seed, noise, (x, y) => {
            const k = (Math.round(y - top) + margin) * stride + Math.round(x - left) + margin
            return refine.road[k] ? 0 : refine.grid.kind[k]
          }, tufts)
        }
        paintWorldBridges(layerContext, network?.bridges ?? bridges, left, top, width, height, step)
        for (const level of levels) {
          const { x, y } = level.terrain!.world!.origin
          const { cx, cy } = groundCenter(level)
          const dx = x - cx - left, dy = Math.round(y * projection) - cy - top
          if (dx >= width * step || dy >= height * step || dx <= -2 * cx || dy <= -2 * cy) continue
          paintPropGround(layerContext, level, left, top, width, height, step)
          if (!inspection) {
            if (!decorations.has(level)) {
              if (decorations.size >= 3) decorations.delete(decorations.keys().next().value!)
              decorations.set(level, decoration(level) ?? null)
            }
            const layer = decorations.get(level)
            if (layer) layerContext().drawImage(layer, dx / step, dy / step, layer.width / step, layer.height / step)
          } else if (level.terrain!.plots?.length) {
            const ctx = layerContext()
            paintPlots({ ctx, canvas: ctx.canvas, ...brushes(ctx) },
              { cx: dx + cx, cy: dy + cy, w: width * step, h: height * step },
              level.terrain!.plots, level.race, random(level.seed ^ 0x16b92d51), 1 / step, tufts)
          }
          if (inspection && level.fort?.moat) {
            const moat = moatInView(level, left, top, width * step, height * step)
            if (moat) {
              const liquid = biomeFor(level.biome).battleArt.liquid
              if (step === .25) channels.push({ moat, x: dx + cx, y: dy + cy, material: surface[liquid] })
              closeMoat(layerContext(), moat, dx + cx, dy + cy, 1 / step, noise,
                liquidPainters[liquid], inspection.pages.get('stake-' + 1 / step)!)
            }
          }
        }
      }
      if (!refine) paintLayers(groundLayer, left, top, width, height, step)
      if (composite) image = ctx.getImageData(0, 0, width, height)
      if (!refine && areas?.length) paintImpacts(image, areas, left, top, step, noise, world, ocean, terrain)
      const shade = terrainShadows(image)
      const { depth } = shade
      const lateScenery = refine && areas?.length
      const columns = !detail && !lateScenery && step <= 256
        ? paintMountains(image, shade, world.ridges, left, top, step, noise, !vegetation) : []
      if (detail && !refine) rockFaces(image, shade, detail.pages.get('ridges')!, detail.ridges, left, top, 1 / step)
      // The distant atlas uses one symbol per stand. Individual crowns keep
      // their physical size across every regional and playable zoom.
      const pad = groveExtent(step)
      const scale = pad / canopyTile.height
      const sprites = inspection?.trees ?? (step > 32 ? [] : treeFrames(world, left - pad, top - pad / 3,
        left + width * step + pad / 2, top + height * step + pad, nearby ?? districts, levels, step,
        nearby?.length ? districtGrove(nearby) : crop, routes && network?.roadAt))
      if (!inspection && !lateScenery) paintTrees(image, sprites, vegetation, shade, left, top, step, scale)
      if (refine) {
        if (!inspection && !lateScenery && relief) {
          for (let k = 0; k < depth.length; k++) if (depth[k] !== -Infinity) relief[k] = 0
        }
        const roadAt = (x: number, py: number, k: number) => {
          const y = py / projection
          const brush = noise(x / 9, py / 4)
          const soil = (.63 * noise(x / 27, py / 20) + .38 * noise(x, py)) * .43 + .42 * brush
          const color = roadColor(x, y, py, spacing, findRoad(x, y), network?.footpath(x, y) ?? -Infinity,
            soil, noise(x / 133, py / 96), noise)
          if (color === 'verge') return soil + brush * .4 > .18 ? refine.verge[k] : undefined
          return color
        }
        const { canvas: close, accents } = closeGround(image, left, top, 1 / spacing, depth, refine.road, roadAt,
          sculpt, paintLayers, surfacePainter(image, refine.grid, noise, ocean, edgeAt), inspection ? refine.grid.kind : undefined)
        const s = 1 / spacing, pad = worldTileApron
        let scenery: ReturnType<typeof paintInspection>
        if (areas?.length || inspection && (inspection.trees.length || inspection.ridges.length)) {
          const ctx = close.getContext('2d')!
          const target = ctx.getImageData(0, 0, close.width, close.height)
          const west = left + pad * (1 - spacing), north = top + pad * (1 - spacing)
          if (areas?.length) paintImpacts(target, areas, west, north, spacing, noise, world, ocean, terrain)
          if (inspection) scenery = paintInspection(target, inspection, west, north, s)
          else {
            // Until the detail pages arrive, keep the native crowns and their shadows above the new bank.
            const shade = terrainShadows(target)
            paintMountains(target, shade, world.ridges, west, north, spacing, noise, false)
            paintTrees(target, sprites, vegetation, shade, west, north, spacing, 1)
            scenery = { depth: shade.depth, owners: undefined }
          }
          ctx.putImageData(target, 0, 0)
        }
        const fine = scenery?.depth
        if (fine) {
          // Keep the existing one-depth-sample-per-world-pixel transfer budget.
          for (let j = pad; j < height - pad; j++) {
            const row = (pad + (j - pad) * s + s / 2) * close.width
            for (let i = pad; i < width - pad; i++)
              depth[j * width + i] = fine[row + pad + (i - pad) * s + s / 2]
          }
        }
        paintSanctums(close, levels, left, top, spacing, depth, width)
        return { canvas: close, columns, sprites, depth, accents: accents(sprites, tufts, scenery, channels, areas ?? []) }
      }
      ctx.putImageData(image, 0, 0)
      paintSanctums(canvas, levels, left, top, step, depth, width)
      return { canvas, columns, sprites, depth }
    }
    function background() {
      ctx.putImageData(image, 0, 0)
      return canvas
    }
    return { meadow, finish, background }
  }
  return { terrainTile, noise, ocean }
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
  const moat = fort && settlementMoat(fort, level.buildings[fort.keep], level.cityWall)
  const plots = level.terrain!.plots ?? []
  if (!moat && !plots.length) return
  const { cx, cy } = groundCenter(level)
  const view = { cx, cy, w: 2 * cx, h: 2 * cy }
  const brush = pixels(view.w, view.h)
  paintPlots(brush, view, plots, race, random(seed ^ 0x16b92d51))
  if (moat) paintMoat(brush, view, moat, grain(seed), liquidPainters[biomeFor(biome).battleArt.liquid])
  return brush.canvas
}

// The capital and the large landforms are known before drainage and roads finish.
export function* paintAtlasSketch(seed: number, layout: WorldLayout) {
  const level = firstBattle(seed, layout)
  const opening = level.terrain!.world!
  const world = worldSurface(seed, opening.roads, [], opening.water, [])
  const { terrainTile } = worldPainter(world, undefined, [], undefined)
  const { centerX, centerY, worldWidth, worldHeight } = world.relief.grid
  for (const step of [16, 1024]) {
    const x = step === 16 ? 0 : centerX, y = step === 16 ? 0 : centerY * projection
    const w = step === 16 ? 96 : Math.ceil(worldWidth / (2 * step))
    const h = step === 16 ? 56 : Math.ceil(worldHeight * projection / (2 * step))
    const { canvas } = terrainTile(x - w * step, y - h * step, 2 * w, 2 * h, step, [level]).finish()
    yield { bitmap: canvas.transferToImageBitmap(), step, x, y }
  }
}

export function paintWorldAtlas(plan: AtlasPlan, sheet: ImageData) {
  const world = materializeWorld(plan)
  let district = cacheDistricts(world)
  const routes = atlasNetworks(world)
  function regionsForWorld() {
    return world.sites.filter(site => !world.impacts.lost.has(site.id) && (site.id || site.town || site.id === world.recorded?.id)).map(site => {
      const bounds = site.id === world.recorded?.id ? world.recorded : districtBounds(site)
      return { site, ...groundCenter(bounds) }
    })
  }
  let regions = regionsForWorld()
  function distantLines() {
    const networks = regions.map(({ site }) => routes(site))
    const cuts: RoadCut[] = networks.map(n => recordedBounds(n) ?? { origin: n.origin, edge: n.edge })
    const lines = plan.roads.flatMap(({ points }) => regionalLines(points, cuts))
    const saved = networks.find(n => 'samples' in n.footpaths)
    const bounds = saved && recordedBounds(saved)
    for (const network of networks) {
      const { origin, streets, footpaths } = network
      const point = (p: typeof origin) => ({ x: origin.x + p.x, y: origin.y + p.y })
      for (const { a, b, kind, radius } of streets ?? []) {
        if (kind === 'lane') continue
        const piece = { a: point(a), b: point(b), radius, surface: 'dirt' as const, bridge: false }
        const parts = bounds && network !== saved ? outsideRoadBounds(bounds, piece) : [piece]
        for (const part of parts) lines.push([part.a, part.b])
      }
      if ('samples' in footpaths) {
        const samples = streets ? footpaths.approaches : [...footpaths.approaches, ...footpaths.samples.map(s => s.a)]
        for (const a of samples) lines.push([a, { x: a.x + 1, y: a.y }])
      }
    }
    return lines
  }
  let lines: ReturnType<typeof distantLines> | undefined
  const { recorded } = plan
  const origin = recorded && world.sites.find(site => site.id === recorded.id)
  let crop = recorded && origin && recorded.version >= 16 ? {
    ...savedRoadBounds(plan.seed, origin, recorded),
    version: recorded.version, cells: recorded.terrain.cells,
  } : undefined
  const bridges = bridgeRuns(world.roads.flatMap(road => road.pieces))
  let { terrainTile, noise, ocean } = worldPainter(world, sheet, bridges, crop)
  function refreshDistricts() {
    district = cacheDistricts(world)
    regions = regionsForWorld()
    lines = undefined
    if (crop && !world.recorded) {
      crop = undefined
      terrainTile = worldPainter(world, sheet, bridges, crop).terrainTile
    }
  }
  function rebuild(town: Town) {
    const site = world.sites.find(s => s.id === town.id)
    if (!site) throw new RangeError(`Settlement ${town.id} is outside the atlas.`)
    applyTown(world, site, town.level === 0 ? undefined : town)
    routes.invalidate(site.id)
    refreshDistricts()
  }
  function scars(impacts: readonly Scar[]) {
    const lost = world.impacts.lost.size
    for (const impact of impacts) world.impacts.add(impact)
    if (world.impacts.lost.size === lost) {
      district = cacheDistricts(world)
      return
    }
    for (const site of world.sites) {
      if ((!site.town && world.recorded?.id !== site.id) || !world.impacts.lost.has(site.id)) continue
      if (world.recorded?.id === site.id) world.recorded = undefined
      applyTown(world, site, undefined)
      routes.invalidate(site.id)
    }
    refreshDistricts()
  }

  // At these scales a sample can skip an entire river or road. Trace their centerlines instead.
  function drawRoutes(canvas: OffscreenCanvas, left: number, top: number, step: number) {
    const { width, height } = canvas
    // Include the feathered apron, round caps and antialiasing. Keep crossing paths intact.
    const west = left - 2 * step, east = left + (width + 2) * step
    const north = (top - 2 * step) / projection, south = (top + (height + 2) * step) / projection
    const ctx = canvas.getContext('2d')!
    ctx.save()
    ctx.translate(-left / step, -top / step)
    ctx.scale(1 / step, projection / step)
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.beginPath()
    for (const { a, b } of plan.drainage.rivers) {
      if (Math.max(a.x, b.x) < west || Math.min(a.x, b.x) > east ||
        Math.max(a.y, b.y) < north || Math.min(a.y, b.y) > south) continue
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
    }
    ctx.lineWidth = step * .9
    ctx.strokeStyle = '#287d97'
    ctx.stroke()
    ctx.beginPath()
    for (const points of lines ??= distantLines()) {
      if (points.every(p => p.x < west) || points.every(p => p.x > east) ||
        points.every(p => p.y < north) || points.every(p => p.y > south)) continue
      ctx.moveTo(points[0].x, points[0].y)
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
    }
    ctx.lineWidth = step * .65
    ctx.strokeStyle = '#c6a06b'
    ctx.stroke()
    ctx.restore()
  }

  const { worldWidth, worldHeight, centerX, centerY } = world.relief.grid
  const center = { x: centerX, y: centerY * projection }
  function distantTerrain(canvas: OffscreenCanvas, left: number, top: number, step: number, areas: readonly Footprint[]) {
    drawRoutes(canvas, left, top, step)
    const ctx = canvas.getContext('2d')!
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    paintImpacts(image, areas, left, top, step, noise, world, ocean)
    const shade = terrainShadows(image)
    paintMountains(image, shade, world.ridges, left, top, step, noise, false)
    shade.apply()
    ctx.putImageData(image, 0, 0)
  }

  let baseMap: OffscreenCanvas | undefined
  function overview() {
    const w = Math.ceil(worldWidth / (2 * overviewStep))
    const h = Math.ceil(worldHeight * projection / (2 * overviewStep))
    const left = center.x - w * overviewStep, top = center.y - h * overviewStep
    baseMap ??= terrainTile(left, top, 2 * w, 2 * h, overviewStep, []).background()
    const { canvas, ctx } = pixels(2 * w, 2 * h)
    ctx.drawImage(baseMap, 0, 0)
    const areas = world.impacts.crop(left, top / projection, left + canvas.width * overviewStep, (top + canvas.height * overviewStep) / projection)
    distantTerrain(canvas, left, top, overviewStep, areas)
    return canvas
  }

  const masks = new Map<number, OffscreenCanvas>()
  function feather(canvas: OffscreenCanvas) {
    let mask = masks.get(canvas.width)
    if (!mask) {
      mask = tileMask(canvas.width)
      masks.set(canvas.width, mask)
    }
    const ctx = canvas.getContext('2d')!
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(mask, 0, 0)
  }

  // The permanent overview supplies the interior. Only paint the exposed sea beneath it.
  function oceanTile(left: number, top: number, resolution: number, step: number) {
    const size = resolution + 2 * worldTileApron
    const { canvas, ctx } = pixels(size, size)
    const image = ctx.createImageData(size, size)
    for (let j = 0; j < size; j++) {
      const y = (top + (j - worldTileApron) * step) / projection
      const dy = worldHeight / 2 - Math.abs(y - centerY)
      for (let i = 0; i < size; i++) {
        const x = left + (i - worldTileApron) * step
        const edge = Math.min(dy, worldWidth / 2 - Math.abs(x - centerX))
        if (edge <= step / projection) paint(image, i, j, outerOcean(x, y, edge, noise))
      }
    }
    ctx.putImageData(image, 0, 0)
    feather(canvas)
    return canvas
  }

  function sitesAround(x: number, y: number, half: number) {
    const nearby = atlasDistricts(world, x, y / projection,
      half + canopyTile.width / 2, (half + canopyTile.height) / projection)
    const sites = nearby.filter(({ site, level }) => {
      const { cx, cy } = groundCenter(level)
      return Math.abs(x - site.x) <= half + cx && Math.abs(y - Math.round(site.y * projection)) <= half + cy
    }).map(d => d.site)
    const levels = sites.map(district)
    return { nearby, sites, levels }
  }

  function prepareTile(left: number, top: number, resolution: number, step: number) {
    const size = resolution * step
    const sample = Math.max(1, step)
    const native = size / sample
    const pad = worldTileApron * sample
    const width = native + 2 * worldTileApron
    const half = size / 2 + pad
    const x = left + size / 2, y = top + size / 2
    if (step > 16 && (Math.abs(x - center.x) >= worldWidth / 2 + half ||
      Math.abs(y - center.y) >= worldHeight * projection / 2 + half)) {
      return { needs: new Set<string>(), draw: () => ({
        canvas: oceanTile(left, top, resolution, step), settlements: [], depth: undefined, accents: undefined,
      }) }
    }
    const margin = worldTileApron * step
    const west = left - margin, north = top - margin
    const east = left + size + margin, south = top + size + margin
    const areas = world.impacts.crop(west - impactFringe, north / projection - impactFringe,
      east + impactFringe, south / projection + impactFringe)
    if (step > 64) {
      const base = terrainTile(west, north, width, width, step, [])
      return { needs: new Set<string>(), draw: () => {
        const canvas = base.background()
        distantTerrain(canvas, west, north, step, areas)
        feather(canvas)
        return { canvas, settlements: [], depth: undefined, accents: undefined }
      } }
    }
    // A tile can be submerged while a surviving crown or peak still projects onto it.
    const reach = groveExtent(step)
    const covered = lastCoveringImpact(areas, west - reach, (north - reach) / projection, east + reach, (south + reach) / projection)
    const ridges = step <= districtStep || covered >= 0 ? nearbyRidges(world.ridges, x, y, size / 2 + margin) : []
    if (covered >= 0 && !ridges.length) {
      return { needs: new Set<string>(), draw: () => {
        const extent = resolution + 2 * worldTileApron
        const { canvas, ctx } = pixels(extent, extent)
        const image = ctx.createImageData(extent, extent)
        paintImpacts(image, areas, west, north, step, noise, world, ocean)
        ctx.putImageData(image, 0, 0)
        feather(canvas)
        const accents = step === .25 ? ambientPatches(image, west, north, areas) : undefined
        return { canvas, settlements: [], depth: undefined, accents }
      } }
    }
    const { nearby, sites, levels } = step > districtStep ? { nearby: [], sites: [], levels: [] } : sitesAround(x, y, half)
    const regional = step > districtStep ? regions.filter(({ site, cx, cy }) =>
      Math.abs(site.x - x) <= half + cx + 128 && Math.abs(site.y * projection - y) <= half + cy + 128
    ).map(({ site }) => routes(site)) : undefined
    const ground = terrainTile(left - pad, top - pad, width, width, step, levels, nearby, regional, areas)
    const scale = 1 / step
    const trees = step < 1 ? treeFrames(world, left - pad - canopyTile.width, top - pad - canopyTile.height / 3,
      left + size + pad + canopyTile.height / 2, top + size + pad + canopyTile.height, nearby, levels, 1,
      nearby.length ? districtGrove(nearby) : crop, undefined).filter(t =>
        t.x >= left - margin - t.width * .9 && t.x <= left + size + margin + t.width / 2 && t.y >= top - margin - t.height * .31
        && t.y - t.top <= top + size + margin) : []
    const needs = new Set<string>()
    if (ridges.length && step <= districtStep) needs.add('ridges')
    if (step < 1) {
      if (ground.meadow) needs.add('meadow-' + scale)
      for (const tree of trees) needs.add(groveKey(tree, scale))
      if (levels.some(level => moatInView(level, left - margin, top - margin, size + 2 * margin, size + 2 * margin)))
        needs.add('stake-' + scale)
    }
    function draw(pages?: Pages) {
      const detail = pages && (step < 1 || needs.has('ridges')) ? { trees, ridges, pages } : undefined
      const { canvas, depth, accents } = ground.finish(detail)
      feather(canvas)
      const settlements = levels.map((level, i) => {
        const { id, x, y } = sites[i]
        const { width, height, race, buildings, towers, fort, cityWall } = level
        const { props, ornaments } = level.terrain!.world!
        return { id, x, y, width, height, race, buildings, towers, fort, cityWall, props, ornaments }
      })
      const lights = areas.length && step !== .25 ? accents?.filter(g => !impactAt(areas, west + g.x * step, (north + g.y * step) / projection, 0)) : accents
      return { canvas, settlements, accents: lights, depth: depth && step <= districtStep ? packDepth(depth, top, native) : undefined }
    }
    return { needs, draw }
  }
  function tile(left: number, top: number, resolution: number, step: number) {
    return prepareTile(left, top, resolution, step).draw()
  }
  return { prepareTile, tile, oceanTile, overview, center, rebuild, scars }
}

export function worldBattleGround(level: Level) {
  const district = level.terrain!.world!
  // The opening battle starts without planner networks.
  const opening = !district.networks && legacyOpening(district.seed, 0, level)
  const roads = opening ? openingRoads(district.roads, opening) : district.roads
  const world = worldSurface(district.seed, district.regional ?? roads, district.ridges, district.water, district.towns)
  const { x, y } = district.origin
  const { cx, cy } = groundCenter(level)
  const groundY = Math.round(y * projection)
  const crop = district.networks ? district.grove : {
    origin: district.origin, width: level.width, height: level.height, version: level.version, cells: level.terrain!.cells,
  }
  const { terrainTile } = worldPainter(world, undefined, bridgeRuns(roads), crop, roads)
  const { canvas, columns, sprites } = terrainTile(x - cx, groundY - cy, 2 * cx, 2 * cy, 1, [level]).finish()
  const landmarks = sprites.map(tree => ({ ...tree, x: tree.x - x, y: tree.y - groundY }))
  return { canvas, columns, landmarks, mountains: undefined }
}
