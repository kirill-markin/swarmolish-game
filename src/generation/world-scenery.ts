import { random } from '../random.ts'
import { biomeId, type Biome } from '../content/biomes.ts'
import { projection, type Point } from '../world.ts'
import { mix } from './campaign-base.ts'
import { hitBy, intersectsPolygon, type Scar } from './scars.ts'
import { segmentIndex } from './world-grid.ts'
import { unitInterval, type waterways, type WorldRelief } from './world-relief.ts'

export type Ridge = Point & {
  radius: number, depth: number, rise: number, lean: number, seed: number, biome: Biome
}

export const cliffSetback = 186

export function cliffRidge(ridges: readonly Ridge[], site: Point) {
  return ridges.find(ridge => ridge.x === site.x && ridge.y === site.y - cliffSetback)
}

// The vertical extent at each longitude is shared by the collision mask and painted foot.
export function footDepth(ridge: Ridge, u: number) {
  const phase = ridge.seed % 61
  return ridge.depth * Math.sqrt(Math.max(0, 1 - u * u))
    * (.88 + .10 * Math.sin(u * 7 + phase) + .06 * Math.sin(u * 17 - phase))
}

export function ridgeTerrain(ridges: readonly Ridge[]) {
  const near = segmentIndex(ridges.map(ridge => ({ a: ridge, b: ridge, radius: ridge.radius })), 45)
  return (x: number, y: number, margin: number, removed?: ReadonlySet<Ridge>) => near(x, y).some(({ a }) => {
    const u = (x - a.x) / (a.radius + margin)
    return Math.abs(u) < 1 && Math.abs(y - a.y - u * a.lean) <= footDepth(a, u) + margin && !removed?.has(a)
  })
}

export function ridgeHit(ridge: Ridge, impact: Scar) {
  const { x, y, radius, depth, lean } = ridge
  if (!impact.destroyed || Math.abs(impact.x - x) > impact.radius + radius
    || Math.abs(impact.y - y) > impact.radius + Math.abs(lean) + 1.04 * depth) return false
  if (hitBy(impact, x, y)) return true
  // Sample the collision footprint more densely near the two steep tips.
  const foot: Point[] = []
  for (let i = 0; i < 128; i++) {
    const u = Math.cos(i * Math.PI / 64)
    foot.push({ x: x + radius * u, y: y + lean * u + (i < 64 ? 1 : -1) * footDepth(ridge, u) })
  }
  return intersectsPolygon(impact, foot)
}

export function affectedRidges(ridges: readonly Ridge[], impacts: readonly Scar[]) {
  // Invalidate the peak, its shadow and the base even on tiles beyond the strike.
  return ridges.flatMap(ridge => {
    const index = impacts.findIndex(impact => ridgeHit(ridge, impact))
    if (index < 0) return []
    const { x, y, radius, depth, lean, rise } = ridge
    return [{ index, x, y, radius: Math.hypot(radius + rise + depth, (1.25 * rise + depth) / projection + Math.abs(lean)) }]
  })
}

export function worldRidges(relief: WorldRelief, water: ReturnType<typeof waterways>, sites: readonly Point[]) {
  const ridges: Ridge[] = []
  const { left, top, right, bottom } = relief.grid
  const stride = 1370
  const nearbySites = segmentIndex(sites.map(site => ({ a: site, b: site, radius: 1850 })), 0)
  function dry(x: number, y: number) {
    return water.stillWater(x, y, relief.elevation(x, y)) < -10 && water.riverAt(x, y) < -35
  }
  for (let row = Math.ceil(top / stride); row * stride < bottom; row++) {
    for (let col = Math.ceil(left / stride); col * stride < right; col++) {
      const roll = random(mix(relief.seed ^ Math.imul(col, 720193) ^ Math.imul(row, 968399)))
      let x = col * stride + roll(stride), y = row * stride + roll(stride)
      const z = relief.elevation(x, y)
      if (z < 105) continue
      const rugged = relief.smooth(x / 3450 + 29, y / 2970 - 41) + .39 * relief.smooth(x / 1350 - 67, y / 910)
        + Math.min(.38, z / 6500) + relief.inferno(x, y) * .1
      if (rugged < .35 * (1 - relief.ruggedness) - .22 + roll(54) / 100) continue
      const massif = rugged > .65
      const length = massif ? 9 + roll(9) : 2 + roll(5)
      let direction = roll(628) / 100
      for (let i = 0; i < length; i++) {
        const radius = 175 + roll(massif ? 327 : 236)
        const depth = Math.round(radius * (.40 + roll(26) / 100))
        const rise = Math.round(radius * (.64 + roll(69) / 100) * (massif ? 1.13 : 1))
        const lean = Math.round(depth * (roll(121) - 60) / 100)
        const seed = roll(2 ** 32)
        const reserved = nearbySites(x, y).some(({ a }) => Math.abs(a.x - x) < radius + 470
          && a.y > y - rise / projection - 460 && a.y < y + depth + 580)
        if (!reserved && Math.hypot(x, y) > 950 + radius + rise && dry(x, y) && [-.8, -.4, 0, .4, .8].every(u =>
          dry(x + u * radius, y + lean * u - depth * .65) && dry(x + u * radius, y + lean * u + depth * .65))) {
          ridges.push({ x, y, seed, radius, depth, rise, lean, biome: relief.inferno(x, y) > .54 ? biomeId.inferno : biomeId.grassland })
        }
        direction += (roll(131) - 65) / 100
        x += Math.round(Math.cos(direction) * radius * 1.21)
        y += Math.round(Math.sin(direction) * depth * 1.30)
      }
    }
  }
  return ridges
}

export function lavaDepth(relief: WorldRelief, x: number, y: number, heat: number, wet: number) {
  if (heat < .52 || wet > -14) return -50
  const { smooth } = relief
  const u = x + 96 * smooth(x / 245 - 18, y / 181)
  const v = y + 82 * smooth(x / 221, y / 269 + 16)
  const pocket = smooth(u / 390 - 35, v / 331 + 5) + .27 * smooth(u / 148, v / 131 - 9)
    + .09 * smooth(x / 66 + 14, y / 51)
  return (pocket - .93 + .25 * heat) * 106 - 100 * (1 - unitInterval((-wet - 14) / 15))
    - 55 * (1 - unitInterval((heat - .52) / .38))
}
