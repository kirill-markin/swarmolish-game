import { scarOutline, type Scar } from '../generation/scars.ts'
import { meteorShower } from '../meteor-shower.ts'
import { maxSpellPoints } from '../spell-path.ts'
import { projection } from '../world-core.ts'
import type { Point } from '../world.ts'
import type { AtlasView } from './atlas.ts'

export function spellPoint(screen: Point, view: AtlasView, width: number, height: number): Point {
  return {
    x: view.x + (screen.x - width / 2) / view.zoom,
    y: (view.y + (screen.y - height / 2) / view.zoom) / projection,
  }
}

export function spellStroke(start: Point, limit: number) {
  const path = [start]
  const spacing = Math.max(3, limit / (maxSpellPoints - 2))
  let anchor = 0, used = 0, length = 0
  function add(point: Point) {
    if (used >= limit) return
    const from = path[anchor]
    const dx = point.x - from.x, dy = point.y - from.y
    const span = Math.hypot(dx, dy)
    length = Math.min(used + span, limit)
    if (!span) {
      path.length = anchor + 1
      return
    }
    const remaining = limit - used
    path[anchor + 1] = span <= remaining ? point
      : { x: from.x + dx * remaining / span, y: from.y + dy * remaining / span }
    // Let the tip follow small movements without storing every pointer event.
    if (span >= spacing || length === limit) {
      anchor++
      used = length
    }
  }
  return { path, add, get ready() { return length >= 8 } }
}

export function spellInReach(wizard: Point, range: number, points: readonly Point[], additional?: (point: Point) => boolean): boolean {
  return points.every(p => (wizard.x - p.x) ** 2 + (wizard.y - p.y) ** 2 <= range ** 2 || !!additional?.(p))
}

export function impactPath(area: Scar): string {
  const impacts = area.spell === 'armageddon' ? meteorShower(area, area.radius) : [area]
  const relative = ({ x, y }: Point) => `${(x - area.x).toFixed(2)} ${(y - area.y).toFixed(2)}`
  return impacts.map(hit => `M${scarOutline(hit).map(relative).join(' ')}Z`).join('')
}
