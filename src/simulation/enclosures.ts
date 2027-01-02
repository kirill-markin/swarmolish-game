import { settlementMoat } from '../city-moat.ts'
import { armor } from '../content/armor.ts'
import { citySections, cityZones, outside, outworkMask, north, sectionGeometry, wardClearance, insideCity } from '../city-wall.ts'
import { crossesWall, crossesWater, fortGeometry, fortPoint, initialFortOverlap, overlaps, protectedGround, wallTargetPoint, type Wall } from '../fort.ts'
import type { GameSnapshot, GuardSnapshot, Level, Point } from '../world.ts'
import type { createGrid } from './grid.ts'
import type { BattleInput } from './battle-input.ts'

type Geometry = ReturnType<typeof fortGeometry>
type Ring = 'city' | 'keep'
export type Section = Wall & { zones?: number, ring: Ring, geometry: Geometry, gate: boolean, maxHp: number, post: boolean }
type Bodies = {
  civilians: { occupies: (wall: Wall, geometry: Geometry) => boolean } | undefined
  grid: ReturnType<typeof createGrid>, units: Float32Array, guards: readonly GuardSnapshot[], radius: (i: number) => number
}
type Neighbor = Point & { barriers: Barriers }
export type Barriers = ReturnType<typeof createBarriers>

// A projected half-module plus the wall thickness fits in 24 world units.
export function wallReach(size: number): number {
  return 24 + 2 * size
}

export function keepGate(level: Level): Wall {
  const fort = level.fort!
  const center = level.buildings[fort.keep]
  const p = fortPoint(center, fort.gate.x, fort.gate.y, fortGeometry(fort))
  return { ...fort.gate, vertical: Math.abs(p.x - center.x) > Math.abs(p.y - center.y) }
}

export function protectedBrush(level: Level, frame: GameSnapshot | undefined, x: number, y: number, size: number) {
  const { fort, cityWall } = level
  if (fort && frame?.hp[fort.keep] !== 0 && protectedGround(level, x, y, size)) {
    if (!frame?.keepGate) return !level.town
    if (!level.town && !frame.keepGate.breached) return true
    const geometry = fortGeometry(fort)
    if (fort.walls.some((w, i) => frame.wallHp[i] && overlaps(w, x, y, size, geometry))
      || (frame.keepGate.hp && !frame.keepGate.open && overlaps(keepGate(level), x, y, size, geometry))) return true
  }
  if (cityWall) {
    const city = frame?.cityWall
    const access = city?.access ?? (city?.breached ? outside | north : outside)
    const zones = cityZones(cityWall, x, y, size)
    if (!level.town && zones & ~access) return true
    if (!city || zones === outside || (insideCity(cityWall, x, y, size) && wardClearance(cityWall, x, y) >= size)) return false
    return citySections(cityWall).some((w, i) => city.hp[i] && !city.open[i] && overlaps(w, x, y, size, sectionGeometry(w)))
  }
  return false
}

export function createBarriers(level: BattleInput, invalidate: (section?: Point) => void, bodies: () => Bodies) {
  const { cityWall, fort } = level
  const keep = fort && level.buildings[fort.keep]
  const moat = fort && settlementMoat(fort, keep!, cityWall)
  const sections: Section[] = []
  if (fort) {
    const geometry = fortGeometry(fort)
    for (const w of fort.walls) sections.push({ ...w, geometry, ring: 'keep', gate: false, maxHp: fort.maxHp, post: true })
    const gateHp = cityWall?.bastion ? fort.maxHp : Math.min(fort.maxHp / 2, Math.ceil(fort.maxHp / 3))
    sections.push({ ...keepGate(level), geometry, ring: 'keep', gate: true, maxHp: gateHp, post: false })
    if (moat) {
      for (const [i, home] of level.guards.entries()) {
        if (initialFortOverlap(fort, moat, home, home.creature.body.radius)) {
          throw new RangeError(`Guard ${i} at (${home.x}, ${home.y}) overlaps the fort or moat`)
        }
      }
    }
  }
  const keepCount = sections.length
  if (cityWall) {
    for (const wall of citySections(cityWall)) sections.push({ ...wall, geometry: sectionGeometry(wall), ring: 'city', gate: !!wall.gate })
  }
  const hp = sections.map(w => w.maxHp)
  const open = sections.map(w => w.gate)
  const gates = sections.flatMap((w, i) => w.gate ? [i] : [])
  const breached = { city: false, keep: false }
  const door = { resistance: 'wood', ignition: null } as const
  const gate = { wall: door, armor: armor.gate }
  const rampart = level.rampart && { wall: level.rampart.material, armor: level.rampart.armor }
  const keepDoor = level.rampart && { wall: cityWall?.bastion ? level.rampart.material : door, armor: level.rampart.gateArmor }
  const outer = level.cityMaterial && { wall: level.cityMaterial, armor: armor.wall }
  const inner = level.wardMaterial && { wall: level.wardMaterial, armor: armor.wall }
  const outwork = level.outworkMaterial && { wall: level.outworkMaterial, armor: armor.wall }
  const targets = sections.map(w => {
    if (w.ring === 'keep') return w.gate ? keepDoor! : rampart!
    if (w.gate) return gate
    return w.zones! & outworkMask ? outwork! : w.zones! & outside ? outer! : inner!
  })
  const breaches = new Set<number>()
  function connectedZones(start: number) {
    let access = start
    let previous
    do {
      previous = access
      for (const pair of breaches) if (pair & access) access |= pair
    } while (access !== previous)
    return access
  }
  let access = outside
  let revision = 0
  let neighbors: Neighbor[] = []

  function changed(breach?: Point) {
    if (cityWall) {
      for (let i = keepCount; i < sections.length; i++) if (!hp[i]) breaches.add(sections[i].zones!)
      access = connectedZones(outside)
      breached.city = !!(access & ~(outside | outworkMask))
    }
    revision++
    invalidate(breach)
    for (const { barriers } of neighbors) barriers.invalidate()
  }

  // Include both ends and the same footprint margin as the wall index. The
  // envelope may overestimate which cached queries depend on another district.
  let reach = 0
  let nearestWall = Infinity

  function wallDistance(n: Neighbor, w: Point): number {
    return Math.max(Math.abs(n.x + w.x), Math.abs(n.y + w.y))
  }

  function changedWalls(previous: Neighbor[], current: Neighbor[]) {
    return previous.some(n => !current.some(other => other.barriers === n.barriers && other.x === n.x && other.y === n.y)
      && n.barriers.sections.some(w => wallDistance(n, w) <= reach))
  }

  function connect(next: Neighbor[]) {
    const reset = changedWalls(neighbors, next) || changedWalls(next, neighbors)
    neighbors = next
    nearestWall = Infinity
    for (const n of next) for (const w of n.barriers.sections) {
      nearestWall = Math.min(nearestWall, wallDistance(n, w))
    }
    if (reset) {
      reach = 0
      invalidate()
    }
  }

  const nearby = segmentIndex(sections)
  function solid(i: number) {
    return hp[i] > 0 && !open[i]
  }

  // A guard scans nearby troops in spatial order. Try the last obstruction first,
  // but test the current ray against the live wall even for the same viewer.
  let lastViewer: Point | undefined
  let lastWall = -1
  function intersects(start: Point, end: Point, size: number, blocking: (i: number) => boolean) {
    const first = !size && end === lastViewer ? lastWall : -1
    const radius = Math.max(size, 1e-8)
    if (first >= 0 && blocking(first) && crossesWall(sections[first], start, end, radius, sections[first].geometry)) return true
    return nearby(start, end, wallReach(radius), i => {
      if (i === first || !blocking(i)) return false
      const wall = sections[i]
      if (!crossesWall(wall, start, end, radius, wall.geometry)) return false
      if (!size) {
        lastViewer = end
        lastWall = i
      }
      return true
    })
  }

  function threatened(x: number, y: number, range: number, ranges: readonly number[]) {
    const point = { x, y }
    return nearby(point, point, range, i => {
      const wall = sections[i]
      return hp[i] > 0 && (x - wall.x) ** 2 + (y - wall.y) ** 2 <= ranges[i] ** 2
    })
  }

  function pathFor(blocking: (i: number) => boolean) {
    return (x: number, y: number, goal: Point, size: number): boolean => {
      if (size && moat && crossesWater(moat, x, y, goal.x, goal.y, size)) return false
      if (intersects({ x, y }, goal, size, blocking)) return false
      const extent = Math.max(Math.abs(x), Math.abs(y), Math.abs(goal.x), Math.abs(goal.y)) + wallReach(size)
      reach = Math.max(reach, extent)
      if (extent + 1e-6 < nearestWall) return true
      for (const { barriers, x: dx, y: dy } of neighbors) {
        if (barriers.intersects({ x: x - dx, y: y - dy }, { x: goal.x - dx, y: goal.y - dy }, size, barriers.solid)) return false
      }
      return true
    }
  }
  const clearPath = pathFor(solid)
  const guardPath = pathFor(i => !sections[i].gate && solid(i))

  function blocked(x: number, y: number, size: number) {
    return !clearPath(x, y, { x, y }, size)
  }

  function localProtection(x: number, y: number, size: number): boolean {
    if (level.town) return false
    return !!((fort && !breached.keep && protectedGround(level, x, y, size))
      || (cityWall && (cityZones(cityWall, x, y, size) & ~access)))
  }

  function protectedArea(x: number, y: number, size: number) {
    return localProtection(x, y, size) || neighbors.some(n => n.barriers.localProtection(x - n.x, y - n.y, size))
  }

  function occupied(wall: Wall, geometry: Geometry) {
    const { grid, units, guards, radius, civilians } = bodies()
    if (civilians?.occupies(wall, geometry)) return true
    for (const i of grid.within(units, wall.x, wall.y, 48, 'body')) {
      if (!grid.inAir(i) && !grid.transparent(i) && overlaps(wall, units[i], units[i + 1], radius(i), geometry)) return true
    }
    return guards.some((g, i) => g.hp && !g.airborne && level.guards[i].creature.art !== 'legendary'
      && overlaps(wall, g.x, g.y, level.guards[i].creature.body.radius, geometry))
  }

  // A body already on the threshold may finish crossing. Retry until its entire footprint clears.
  function updateGates(wartime: boolean) {
    let moved = false
    for (const i of gates) {
      if (!hp[i] || open[i] === !wartime) continue
      const w = sections[i]
      if (wartime && (occupied(w, w.geometry) || neighbors.some(n =>
        n.barriers.occupied({ ...w, x: w.x - n.x, y: w.y - n.y }, w.geometry)))) continue
      open[i] = !wartime
      invalidate(w)
      for (const n of neighbors) n.barriers.invalidate({ x: w.x - n.x, y: w.y - n.y })
      moved = true
    }
    // Gates change movement, but only breaches grant permanent district access.
    if (moved) revision++
  }

  function damage(index: number, amount: number, abilities: BattleInput['abilities'], onSapped: (wall: Point, life: number) => void) {
    hp[index] = Math.max(0, hp[index] - amount)
    if (hp[index]) return
    const wall = sections[index]
    breached[wall.ring] = true
    if (abilities?.has('sappers')) {
      const { geometry, vertical } = wall
      sections.forEach((neighbor, i) => {
        if (!hp[i] || neighbor.ring !== wall.ring || neighbor.zones !== wall.zones || neighbor.geometry !== geometry || vertical !== neighbor.vertical) return
        const local = fortPoint(wall, neighbor.x, neighbor.y, geometry)
        const dx = Math.abs(local.x - wall.x), dy = Math.abs(local.y - wall.y)
        if ((vertical ? dx : dy) < 1e-6 && Math.abs(dx + dy - geometry.span) < 1e-6) {
          onSapped(neighbor, hp[i])
          hp[i] = 0
          open[i] = false
        }
      })
    }
    changed(abilities?.has('sappers') ? undefined : wall)
  }

  function collapse(ring?: Ring) {
    for (const [i, w] of sections.entries()) {
      if (ring && w.ring !== ring) continue
      hp[i] = 0
      open[i] = false
      breached[w.ring] = true
    }
    changed()
  }

  function snapshot() {
    const gate = keepCount - 1
    return { wallHp: fort ? hp.slice(0, gate) : [], wallRevision: revision,
      keepGate: fort && { hp: hp[gate], maxHp: sections[gate].maxHp, open: open[gate], breached: breached.keep },
      cityWall: cityWall && { hp: hp.slice(keepCount), open: open.slice(keepCount), breached: breached.city, access } }
  }

  function aim(index: number, x: number, y: number) {
    const wall = sections[index]
    return wallTargetPoint(wall, x, y, wall.geometry)
  }

  function save() {
    const damage: number[] = []
    for (let i = 0; i < hp.length; i++) if (hp[i] !== sections[i].maxHp) damage.push(i, hp[i])
    return { revision, count: hp.length, damage, closed: gates.filter(i => !open[i]) }
  }

  function restore(saved: ReturnType<typeof save>) {
    if (saved.count !== hp.length) throw new RangeError('Saved perimeter does not match this settlement.')
    for (let i = 0; i < saved.damage.length; i += 2) {
      const index = saved.damage[i], value = saved.damage[i + 1]
      if (!sections[index] || !(value >= 0 && value <= sections[index].maxHp)) throw new RangeError('Invalid saved wall damage.')
      hp[index] = value
      if (!value && index < keepCount) breached.keep = true
    }
    for (const index of saved.closed) {
      if (!sections[index]?.gate) throw new RangeError('Invalid saved gate.')
      open[index] = false
    }
    changed()
    revision = saved.revision
  }

  return { sections, targets, hp, gates, breached, connectedZones, updateGates, snapshot, save, restore, solid, damage, collapse, aim, protectedArea, nearby,
    blocked, clearPath, guardPath, intersects, connect, occupied, invalidate, localProtection, threatened, get connected() { return neighbors.length > 0 } }
}

// Index static centers once. Walk long segments in bin-sized steps so diagonal
// queries visit a narrow band rather than every site in the bounding rectangle.
export function segmentIndex(points: readonly Point[]) {
  if (!points.length) return () => false
  const side = 64
  const cell = (n: number) => Math.floor(n / side)
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const firstCol = cell(minX), firstRow = cell(minY)
  const width = cell(maxX) - firstCol + 1
  const bins: number[][] = []
  for (const [i, { x, y }] of points.entries()) {
    const key = cell(x) - firstCol + (cell(y) - firstRow) * width
    ;(bins[key] ??= []).push(i)
  }
  return (start: Point, end: Point, margin: number, test: (i: number) => boolean) => {
    const xMin = Math.min(start.x, end.x) - margin, xMax = Math.max(start.x, end.x) + margin
    if (xMax < minX || xMin > maxX) return false
    const yMin = Math.min(start.y, end.y) - margin, yMax = Math.max(start.y, end.y) + margin
    if (yMax < minY || yMin > maxY) return false
    const dx = end.x - start.x, dy = end.y - start.y
    // Most movement probes fit in one step and need no subdivision or overlap tracking.
    if (Math.abs(dx) <= side && Math.abs(dy) <= side) {
      const left = cell(Math.max(minX, xMin)) - firstCol, right = cell(Math.min(maxX, xMax)) - firstCol
      const top = cell(Math.max(minY, yMin)) - firstRow, bottom = cell(Math.min(maxY, yMax)) - firstRow
      for (let row = top; row <= bottom; row++) {
        for (let col = left; col <= right; col++) {
          const bucket = bins[col + row * width]
          if (!bucket) continue
          for (const i of bucket) {
            if (xs[i] >= xMin && xs[i] <= xMax && ys[i] >= yMin && ys[i] <= yMax && test(i)) return true
          }
        }
      }
      return false
    }
    const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / side)
    // Both bin ranges move monotonically. On a shared row only the leading columns are new.
    let previousTop = 0, previousBottom = -1, previousEdge = 0
    for (let k = 0; k < steps; k++) {
      const x = start.x + dx * k / steps, y = start.y + dy * k / steps
      const left = cell(x + Math.min(0, dx / steps) - margin), right = cell(x + Math.max(0, dx / steps) + margin)
      const top = cell(y + Math.min(0, dy / steps) - margin), bottom = cell(y + Math.max(0, dy / steps) + margin)
      for (let row = top; row <= bottom; row++) {
        const shared = row >= previousTop && row <= previousBottom
        const from = Math.max(firstCol, shared && dx >= 0 ? previousEdge + 1 : left)
        const to = Math.min(firstCol + width - 1, shared && dx < 0 ? previousEdge - 1 : right)
        for (let col = from; col <= to; col++) {
          const bucket = bins[col - firstCol + (row - firstRow) * width]
          if (!bucket) continue
          for (const i of bucket) {
            if (xs[i] >= xMin && xs[i] <= xMax && ys[i] >= yMin && ys[i] <= yMax && test(i)) return true
          }
        }
      }
      previousTop = top
      previousBottom = bottom
      previousEdge = dx >= 0 ? right : left
    }
    return false
  }
}
