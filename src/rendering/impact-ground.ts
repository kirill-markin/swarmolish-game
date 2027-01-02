import type { Footprint } from '../generation/impact-terrain.ts'
import { impactFringe, innerFraction, scarDepth, touches } from '../generation/scars.ts'
import type { WorldSurface } from '../generation/world-network.ts'
import { projection } from '../world-core.ts'
import { paint, tone, type Grain } from './contour.ts'
import type { oceanPainter } from './ocean.ts'
import { sampleTerrain } from './world-samples.ts'

const bank = [0x51483e, 0x74634e, 0x99805b, 0xc49962, 0xdeb978, 0xf1d596]
const basalt = [0x18131c, 0x251d28, 0x352632, 0x48313a, 0x6a4440, 0x8e5842, 0xb4784b, 0xe7a869]
const glass = [0x090917, 0x151329, 0x232040, 0x30294b, 0x494171, 0x6c5a84, 0xa986bc, 0xdec7e4]
const embers = [0x4c1a21, 0x96251b, 0xd8401f, 0xff8126, 0xffc545]

function shore(x: number, y: number, edge: number, north: number, noise: Grain) {
  const py = y * projection
  const grit = noise(x / 4, py / 2) + .42 * noise(x, py)
  const drift = noise(x / 29, y / 22) * 5 + noise(x / 11, y / 9) * 2
  const width = 8 + drift + grit * 2
  if (edge < -width) return
  return tone(bank, 3.9 + .29 * edge + north + grit + .12 * drift)
}

function crater(area: Footprint, x: number, y: number, edge: number, step: number, noise: Grain) {
  const palette = area.spell === 'blackHole' ? glass : basalt
  const meteor = area.spell === 'armageddon'
  const broad = noise(x / 91, y / 68)
  const folds = meteor ? noise(x / 21 + broad, y / 30 - broad) : noise(x / 22, y / 16)
  const fine = step <= 8 ? noise(x / 7, y / 5) : 0
  const chips = step <= 2 ? noise(x / 2, y / 1.7) + .4 * noise(x * 1.8, y * 1.3) : 0
  if (edge < 0) {
    const debris = edge + 5 + 4 * folds + 3 * fine + 3 * chips
    if (debris < 0) return
    return tone(palette, 2.8 + folds + chips + (debris < 1.5 ? 2 : 0))
  }

  const light = (x - area.x + y - area.y) / area.radius
  const rim = Math.min(82, area.radius * (meteor ? .27 + .15 * broad + .08 * folds : .25))
  const depth = edge / area.radius
  const wall = edge / rim + .13 * folds + .08 * fine + .035 * chips
  if (wall < 1) {
    // Broken ledges, with the far wall in shadow. Keep the fault lines off the lip.
    const fault = noise((x + y * .21) / 9, y / 27)
    const shelf = wall * (meteor ? 2.5 + broad + folds : 3) + .32 * fault
    const lip = shelf - Math.floor(shelf)
    const ledge = lip < .15 ? 1.2 : lip > .84 ? -1 : 0
    return tone(palette, 4.4 - 1.9 * wall + light + fault + .65 * fine + .47 * chips + ledge)
  }

  // Keep hot veins and cooled crust continuous where neighboring meteors overlap.
  const heat = meteor ? Math.max(0, Math.min(1.6, .6 - 1.7 * broad)) : 1
  const rift = Math.abs(folds + broad * .5 + .11 * fine + .04 * chips)
  if (area.spell !== 'blackHole' && rift < (.035 + .08 * depth) * heat)
    return tone(embers, 1.9 + fine + 1.2 * depth - 9 * rift + (heat - 1))
  return tone(palette, 2.8 - 2 * depth + .85 * broad + .6 * fine + folds + .32 * chips)
}

export function lastCoveringImpact(areas: readonly Footprint[], left: number, top: number, right: number, bottom: number) {
  return areas.findLastIndex(area => Math.max((left - area.x) ** 2, (right - area.x) ** 2)
    + Math.max((top - area.y) ** 2, (bottom - area.y) ** 2) <= (area.radius * (area.destroyed ? innerFraction : 1)) ** 2
    && !area.islands.some(island => touches(island, left, top, right, bottom)))
}

export function paintImpacts(image: ImageData, areas: readonly Footprint[], left: number, top: number,
  step: number, noise: Grain, world: WorldSurface, ocean: ReturnType<typeof oceanPainter>,
  ground?: ReturnType<typeof sampleTerrain>) {
  if (!areas.length) return
  const { width, height } = image
  const terrain = ground ?? (step <= 64 && areas.some(area => area.spell === 'moonfall')
    ? sampleTerrain(world, left, top, width, height, step, world.roadAt, undefined) : undefined)
  const spans = areas.map(area => {
    const reach = area.radius + impactFringe
    return { area, reach, first: Math.max(0, Math.ceil((area.x - reach - left) / step)),
      last: Math.min(width - 1, Math.floor((area.x + reach - left) / step)) }
  })
  // Resolve overlapping casts one row at a time. Adjacent basins share one
  // shoreline, while a later change of material always replaces the earlier one.
  const owner = new Array<Footprint | undefined>(width)
  const depths = new Float64Array(width)
  for (let j = 0; j < height; j++) {
    const py = top + j * step, y = py / projection
    let start = width, end = -1
    for (const { area, reach, first, last } of spans) {
      if (Math.abs(y - area.y) > reach) continue
      start = Math.min(start, first)
      end = Math.max(end, last)
      for (let i = first; i <= last; i++) {
        const x = left + i * step
        let edge = scarDepth(area, x, y)
        if (edge < -impactFringe) continue
        for (const island of area.islands) {
          edge = Math.min(edge, Math.sqrt((island.x - x) ** 2 + (island.y - y) ** 2) - island.radius)
        }
        const previous = owner[i]
        if (edge < -impactFringe || previous && (edge < 0 || previous.spell === area.spell) && depths[i] >= edge) continue
        owner[i] = area
        depths[i] = edge
      }
    }
    for (let i = start; i <= end; i++) {
      const area = owner[i]
      if (!area) continue
      owner[i] = undefined
      const x = left + i * step, edge = depths[i], water = area.spell === 'moonfall'
      const north = (y - area.y) / area.radius
      if (edge < 0 || water) {
        terrain?.locate(x, py)
        const z = terrain ? terrain.read(terrain.elevation) : world.relief.elevation(x, y)
        const wet = terrain ? terrain.read(terrain.water) : world.water.stillWater(x, y, z)
        if (edge < 0 && wet > 0) continue
        if (edge >= 0) {
          // A river mouth or deep seabed keeps its original depth across the new shoreline.
          const depth = edge * .72
          const slope = wet > depth && terrain ? terrain.northSlope() : north
          paint(image, i, j, ocean(x, py, Math.min(z, -depth), Math.max(wet, depth), slope, step))
          continue
        }
      }
      const color = water ? shore(x, y, edge, north, noise) : crater(area, x, y, edge, step, noise)
      if (color !== undefined) paint(image, i, j, color)
    }
  }
}
