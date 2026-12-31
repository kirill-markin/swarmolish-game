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

export function spellInReach(wizard: Point, range: number, start: Point, end?: Point): boolean {
  const within = (p: Point) => (wizard.x - p.x) ** 2 + (wizard.y - p.y) ** 2 <= range ** 2
  return within(start) && (!end || within(end))
}
