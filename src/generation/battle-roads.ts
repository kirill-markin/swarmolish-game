import { extent, outerBank } from '../fort.ts'
import type { random } from '../random.ts'
import type { Level, Point } from '../world.ts'

const spacing = 4
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)

export function roadBetween(a: Point, b: Point, bend: number): Point[] {
  const dx = b.x - a.x, dy = b.y - a.y
  const distance = length(a, b)
  const steps = Math.max(1, Math.ceil(distance / spacing))
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const sway = Math.sin(t * Math.PI) ** 2 * (bend + Math.sin(t * 2 * Math.PI) * Math.abs(bend) * .5)
    return { x: a.x + dx * t - dy * sway, y: a.y + dy * t + dx * sway }
  })
}

export function battleRoads(level: Level, bearings: readonly Point[] | undefined, roll: ReturnType<typeof random>): Point[] {
  const { width, height, buildings, towers, fort } = level
  const wall = fort && buildings[fort.keep]
  const bank = fort?.moat ? outerBank : extent
  const gate = fort && { x: fort.gate.x, y: wall!.y + bank + 36 }
  const junction = gate ?? buildings[0]
  const margin = bank + 20
  const corners = wall ? [
    { x: wall.x - margin, y: wall.y - margin }, { x: wall.x + margin, y: wall.y - margin },
    { x: wall.x + margin, y: wall.y + margin }, { x: wall.x - margin, y: wall.y + margin },
  ] : []
  const trail: Point[] = []
  const clear = (path: Point[]) => !wall || path.every(p =>
    Math.max(Math.abs(p.x - wall.x), Math.abs(p.y - wall.y)) >= bank + 14)

  function join(a: Point, b: Point) {
    const bend = (roll(2) ? 1 : -1) * Math.min(.24, (19 + roll(27)) / Math.max(1, length(a, b)))
    const curve = roadBetween(a, b, bend)
    if (clear(curve)) {
      trail.push(...curve)
      return
    }
    const straight = roadBetween(a, b, 0)
    if (clear(straight)) {
      trail.push(...straight)
      return
    }
    const detours = corners.flatMap((p, i) => [
      [a, p, b], [a, p, corners[(i + 1) % 4], b], [a, p, corners[(i + 3) % 4], b],
    ]).map(points => {
      const legs = points.slice(1).map((p, i) => roadBetween(points[i], p, 0))
      return { path: legs.flat(), distance: points.slice(1).reduce((sum, p, i) => sum + length(points[i], p), 0) }
    })
    const best = detours.filter(({ path }) => clear(path)).sort((p, q) => p.distance - q.distance)[0]
    if (!best) throw new RangeError(`No road around the fort between (${a.x}, ${a.y}) and (${b.x}, ${b.y})`)
    trail.push(...best.path)
  }

  const sites = [...buildings, ...towers].map(p => p === wall ? junction : p)
    .filter(p => !wall || Math.max(Math.abs(p.x - wall.x), Math.abs(p.y - wall.y)) >= bank + 14)
  for (const [i, site] of sites.entries()) {
    if (!i) continue
    const neighbor = sites.slice(0, i).reduce((a, b) => length(a, site) < length(b, site) ? a : b)
    join(site, neighbor)
  }
  if (fort && gate && wall) {
    trail.push(...roadBetween(wall, fort.gate, 0), ...roadBetween(fort.gate, gate, 0))
  }

  for (const { x, y } of bearings ?? [{ x: -1, y: -.08 }, { x: 1, y: -.08 }, { x: -.15, y: 1 }]) {
    const scale = 1 / Math.max(Math.abs(2 * x / width), Math.abs(2 * y / height))
    const edge = { x: x * scale, y: y * scale }
    const pointAt = (offset: number) => ({
      x: edge.x + x * offset / Math.hypot(x, y), y: edge.y + y * offset / Math.hypot(x, y),
    })
    const inlet = pointAt(-58)
    join(junction, inlet)
    trail.push(...roadBetween(inlet, edge, 0), ...roadBetween(edge, pointAt(256), 0))
  }
  return trail
}
