import { recruitAt, type OutpostSpec } from '../content/buildings.ts'
import { extent, protectedGround, fortGeometry, moatGeometry, outerBank, overlaps, overlapsWater } from '../fort.ts'
import { guardReceivesSupport, inSupportRange } from '../simulation/support.ts'
import type { random } from '../random.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import { projection, radius, recruitDoor, siteSpec, type GuardHome, type Level, type Point, type Tower } from '../world.ts'
import { postRadius, recruitPost } from './recruits.ts'

const grid = 16
// Two ranks of attackers fit between any building and its neighbors.
const ranks = 6 * radius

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
    if (reserveFor !== undefined && distanceToSegmentSquared(p, recruitDoor(level.race, towers[reserveFor], postRadius(guard.creature)), guard)
      < space ** 2) return false
  }
  if (!fort) return true
  if (protectedGround(level, p.x, p.y, size + ranks)) return false
  const moat = moatGeometry(fort, buildings[fort.keep])
  if (fort.walls.some(w => overlaps(w, p.x, p.y, size + ranks, fortGeometry(fort))) || (moat && overlapsWater(moat, p.x, p.y, size + ranks))) return false
  // Leave the road to the gate open.
  return Math.abs(p.x - fort.gate.x) > size + 2 * ranks || p.y < fort.gate.y || p.y > fort.gate.y + 200
}

export function hasSupportTarget(level: Level, source: Point, spec: OutpostSpec, reserve: GuardHome | undefined): boolean {
  const { support } = spec
  if (!support) return true
  const inRange = (point: Point) => inSupportRange(source, point, support.range)
  if (support.kind === 'repair') return level.buildings.some(inRange) || level.towers.some(inRange)
  const kind = support.kind
  const eligible = (guard: GuardHome) => guardReceivesSupport(kind, guard.creature) && inRange(guard)
  return level.guards.some(eligible) || (reserve !== undefined && eligible(reserve))
}

function prefersSupportTarget(guards: readonly GuardHome[], source: Point, spec: OutpostSpec,
  reserve: GuardHome | undefined): boolean {
  const { support, guardBuffer } = spec
  if (!support || support.kind === 'repair') return true
  const kind = support.kind
  const nearby = (guard: GuardHome) => guardReceivesSupport(kind, guard.creature)
    && inSupportRange(source, guard, support.range - (guardBuffer ?? 0))
  return guards.some(guard => guard.reserveFor === undefined && nearby(guard))
    || (kind === 'attack' && reserve !== undefined && nearby(reserve))
}

function placements(level: Level, spec: OutpostSpec, host: Point, reach: number) {
  const { width, height, towers, guards } = level
  const producing = recruitAt(spec, level.number, level.race) !== undefined
  const preferred: { tower: Tower, reserve: GuardHome | undefined }[] = []
  const alternatives: typeof preferred = []
  for (let y = -Math.floor(height / 2 / grid) * grid; y < height / 2; y += grid) {
    for (let x = -Math.floor(width / 2 / grid) * grid; x < width / 2; x += grid) {
      if (spec.guardBuffer === undefined && Math.hypot(host.x - x, host.y - y) > reach + 50) continue
      const tower = { x, y, buildingId: spec.contentId, maxHp: spec.maxHp }
      if (!fits(level, tower, spec)) continue
      const reserve = producing ? recruitPost(level, tower, towers.length) : undefined
      if (producing && !reserve) continue
      if (!hasSupportTarget(level, tower, spec, reserve)) continue
      const spots = prefersSupportTarget(guards, tower, spec, reserve) ? preferred : alternatives
      spots.push({ tower, reserve })
    }
  }
  return preferred.length ? preferred : alternatives
}

export function outskirts(level: Level, sites: readonly (readonly OutpostSpec[])[], start: number, roll: ReturnType<typeof random>) {
  const { buildings, fort } = level
  const towers = [...level.towers]
  const guards = [...level.guards]
  const map = { ...level, towers, guards }
  for (const [n, choices] of sites.entries()) {
    const host = buildings[(start + n) % buildings.length]
    const reach = fort && host === buildings[fort.keep] ? (fort.moat ? outerBank : extent) + 90 : 180
    for (const spec of choices) {
      const spots = placements(map, spec, host, reach)
      if (!spots.length) continue
      const { tower, reserve } = spots[roll(spots.length)]
      towers.push(tower)
      if (reserve) guards.push(reserve)
      break
    }
  }
  return { towers, guards }
}
