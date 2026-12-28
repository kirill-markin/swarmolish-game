import { fortGeometry } from '../fort.ts'
import { interpolate } from '../contour.ts'
import { battleBearings, type Kingdom, type Location } from '../generation/campaign.ts'
import { along } from '../generation/roads.ts'
import { projection, siteFootprint, siteSpec, type Level, type Point } from '../world.ts'
import { atlasGround } from './atlas-ground.ts'
import { grain } from './contour.ts'

export const previewScale = ({ width, height }: Level) => 132 / Math.max(width, height)

function smooth(from: number, to: number, at: number) {
  const t = Math.max(0, Math.min(1, (at - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

export function previewRoads(world: Kingdom, site: Location, level: Level, scale: number) {
  const trail = level.terrain!.trail
  const bearings = battleBearings(world, site)
  const approaches = world.roads(site).map((road, i) => {
    const { x, y } = bearings[i]
    const length = Math.hypot(x, y)
    const edge = length / Math.max(Math.abs(2 * x / level.width), Math.abs(2 * y / level.height))
    const curve = Array.from({ length: 49 }, (_, i) => {
      const t = i / 48
      const point = along(road, road.a.id === site.id ? t : 1 - t)
      const dx = (point.x - site.x) / scale, dy = (point.y - site.y) / scale
      return { x: dx, y: dy, distance: Math.hypot(dx, dy) }
    })
    const dx = x / length, dy = y / length
    const inlet = (point: Point) => Math.hypot(point.x - dx * (edge - 58), point.y - dy * (edge - 58)) < .01
    const join = trail.findIndex(inlet)
    const stem = join < 0 ? -1 : trail.findIndex((point, index) => index > join && inlet(point))
    return { dx, dy, edge, curve, join, stem }
  })
  return trail.map((point, index) => {
    for (const { dx, dy, edge, curve, join, stem } of approaches) {
      const joining = join >= 0 && index >= join && index < stem
      const outward = point.x * dx + point.y * dy
      if (!joining && (outward <= edge - 58 || Math.abs(point.x * dy - point.y * dx) > .01)) continue
      const distance = joining ? Math.hypot(point.x, point.y) : outward
      // Align before the terrain fades so both layers share the approach through the blend.
      const weight = smooth(Math.max(160, edge * .53), edge * .84, distance)
      const blend = joining ? weight * smooth(0, 15, stem - 1 - index) : weight
      if (!blend) continue
      const segment = curve.findIndex(p => p.distance >= distance)
      if (segment < 1) continue
      const a = curve[segment - 1], b = curve[segment]
      const t = (distance - a.distance) / (b.distance - a.distance)
      return {
        x: point.x + (a.x + (b.x - a.x) * t - point.x) * blend,
        y: point.y + (a.y + (b.y - a.y) * t - point.y) * blend,
      }
    }
    return point
  })
}

export function previewCoverage(world: Kingdom, site: Location, level: Level, scale: number, halfWidth: number, halfHeight: number) {
  const radius = Math.ceil(Math.max(halfWidth, halfHeight) * scale) + 4
  const siteY = site.y * projection
  const ground = atlasGround(world, grain(world.seed), {
    left: Math.floor(site.x) - radius, top: Math.floor(siteY) - radius, size: 2 * radius + 2,
  })
  const foundations = [...level.buildings, ...level.towers].map((site, index) => {
    const { x, y } = site
    const { radius, height } = siteFootprint(site, siteSpec(level, index))
    return { x, y: y * projection - height * .27, rx: radius + 32, ry: height * .64 + 26 }
  })
  const keep = level.fort && level.buildings[level.fort.keep]
  const { outerBank } = fortGeometry(level.fort)
  const bank = level.fort?.moat ? outerBank + 28 : outerBank - 12
  const fieldWidth = level.width / 2, fieldHeight = level.height * projection / 2
  return ({ x, y }: Point) => {
    const atlasX = site.x + x * scale, atlasY = siteY + y * scale
    const wet = interpolate(atlasX, atlasY, ground.wetness)
    const land = 1 - smooth(-.063, .004, wet)
    const edge = 1 - smooth(.57, 1.04, Math.hypot(x / fieldWidth, y / fieldHeight))
    let landmarks = 0
    for (const site of foundations) {
      const distance = Math.hypot((site.x - x) / site.rx, (site.y - y) / site.ry)
      landmarks = Math.max(landmarks, 1 - smooth(.82, 1.36, distance))
    }
    if (keep) {
      const distance = Math.max(Math.abs(x - keep.x), Math.abs(y / projection - keep.y))
      landmarks = Math.max(landmarks, 1 - smooth(bank, bank + 36, distance))
    }
    return Math.max(edge * land, landmarks)
  }
}
