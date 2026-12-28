import { outposts, recruitAt, type Outpost } from '../content/buildings.ts'
import { extent, moatGeometry, outerBank, overlaps, overlapsWater } from '../fort.ts'
import type { random } from '../random.ts'
import { supportRange } from '../simulation/support.ts'
import { projection, radius, siteSpec, type GuardHome, type Level, type Point, type Tower } from '../world.ts'
import { postRadius, recruitPost } from './recruits.ts'

const grid = 16
// Two ranks of attackers fit between any building and its neighbors.
const ranks = 6 * radius

function distanceToPath({ x, y }: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(x - a.x - t * dx, y - a.y - t * dy)
}

// A tall building right in front would hide the one behind it.
function hides(front: Point, height: number, back: Point, width: number): boolean {
  const drop = (front.y - back.y) * projection
  return drop > 0 && drop < height - 10 && Math.abs(front.x - back.x) < width
}

function fits(level: Level, p: Point, { radius: size, height: roof }: { radius: number, height: number }): boolean {
  const { width, height, buildings, towers, guards, fort } = level
  // Corners belong to the landscape. Keep to the middle of the map and its cross lanes.
  if (Math.abs(p.x) > width / 2 - 130 || Math.abs(p.y) > height / 2 - 100) return false
  if (Math.abs(p.x) > width / 2 - 270 && Math.abs(p.y) > height / 2 - 230) return false
  if ([...buildings, ...towers].some((site, i) => {
    const spec = siteSpec(level, i)
    const width = 0.6 * (spec.radius + size)
    return Math.hypot(site.x - p.x, site.y - p.y) < spec.radius + size + ranks + 2 * radius
      || hides(p, roof, site, width) || hides(site, spec.height, p, width)
  })) return false
  for (const guard of guards) {
    const { x, y, reserveFor } = guard
    const space = postRadius(guard.creature) + size + ranks
    if (Math.hypot(x - p.x, y - p.y) < space) return false
    if (reserveFor !== undefined && distanceToPath(p, towers[reserveFor], { x, y }) < space) return false
  }
  if (!fort) return true
  const moat = moatGeometry(fort, buildings[fort.keep])
  if (fort.walls.some(w => overlaps(w, p.x, p.y, size + ranks)) || (moat && overlapsWater(moat, p.x, p.y, size + ranks))) return false
  // Leave the road to the gate open.
  return Math.abs(p.x - fort.gate.x) > size + 2 * ranks || p.y < fort.gate.y || p.y > fort.gate.y + 200
}

export function outskirts(level: Level, kinds: readonly Outpost[], start: number, roll: ReturnType<typeof random>) {
  const { width, height, buildings, fort } = level
  const towers = [...level.towers]
  const guards = [...level.guards]
  const map = { ...level, towers, guards }
  for (const [n, kind] of kinds.entries()) {
    const spec = outposts[kind]
    const producing = recruitAt(kind, level.number) !== undefined
    const host = buildings[(start + n) % buildings.length]
    const reach = fort && host === buildings[fort.keep] ? (fort.moat ? outerBank : extent) + 90 : 180
    const spots: { tower: Tower, reserve: GuardHome | undefined }[] = []
    for (let y = -Math.floor(height / 2 / grid) * grid; y < height / 2; y += grid) {
      for (let x = -Math.floor(width / 2 / grid) * grid; x < width / 2; x += grid) {
        const near = kind === 'hospital'
          ? level.guards.some(g => g.reserveFor === undefined && Math.hypot(g.x - x, g.y - y) <= supportRange - 70)
          : Math.hypot(host.x - x, host.y - y) <= reach + 50
        if (!near || !fits(map, { x, y }, spec)) continue
        const tower = { x, y, kind, maxHp: spec.maxHp }
        const reserve = producing ? recruitPost(map, tower, towers.length) : undefined
        if (!producing || reserve) spots.push({ tower, reserve })
      }
    }
    if (!spots.length) continue
    const { tower, reserve } = spots[roll(spots.length)]
    towers.push(tower)
    if (reserve) guards.push(reserve)
  }
  return { towers, guards }
}
