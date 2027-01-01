import { hitBy, type Scar } from '../generation/scars.ts'
import type { Kingdom } from '../generation/campaign.ts'
import { districtReserve, protectedRadius } from '../generation/settlement-size.ts'
import { projection } from '../world-core.ts'
import type { Point } from '../world.ts'
import type { AtlasView } from './atlas.ts'

export function spellPoint(screen: Point, view: AtlasView, width: number, height: number): Point {
  return {
    x: view.x + (screen.x - width / 2) / view.zoom,
    y: (view.y + (screen.y - height / 2) / view.zoom) / projection,
  }
}

export function spellEnd(start: Point, point: Point, distance: number, spell: 'tornado' | 'iceWall'): Point | undefined {
  const dx = point.x - start.x, dy = point.y - start.y
  const length = Math.hypot(dx, dy)
  if (length < 8) return
  if (spell === 'iceWall' && length <= distance) return point
  return { x: start.x + dx * distance / length, y: start.y + dy * distance / length }
}

export function spellInReach(wizard: Point, range: number, start: Point, end?: Point, additional?: (point: Point) => boolean): boolean {
  const within = (p: Point) => (wizard.x - p.x) ** 2 + (wizard.y - p.y) ** 2 <= range ** 2 || !!additional?.(p)
  return within(start) && (!end || within(end))
}

// Use the same dry approaches as the terrain worker at the edge of a new lake.
export function lakeShore(world: Kingdom, impact: Scar) {
  let count = 0
  const islands: (Point & { radius: number })[] = []
  for (const site of world.plan.sites) {
    if (world.scarred(site)) continue
    if (hitBy(impact, site.x, site.y)) {
      count++
      continue
    }
    const radius = protectedRadius(site, districtReserve(site), impact)
    const x = site.x - impact.x, y = site.y - impact.y
    if (x * x + y * y < (radius + impact.radius) ** 2) islands.push({ x, y, radius })
  }
  return { count, islands }
}
