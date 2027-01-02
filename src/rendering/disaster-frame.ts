import { citySections } from '../city-wall.ts'
import type { PropBlock } from '../generation/neighborhood.ts'
import type { Location } from '../generation/campaign.ts'
import { hitBy, troopImpact, type Scar } from '../generation/scars.ts'
import { segmentIndex } from '../generation/world-grid.ts'
import { arrowPosition, boltPosition, shellPosition } from '../projectile-position.ts'
import type { createBattlefield } from '../world-battles.ts'
import { stride, type Arrow, type Bolt, type BuildingCondition, type GameSnapshot, type Level, type Point, type Shell } from '../world.ts'
import type { OpenCountry } from './strays.ts'

type Troops = OpenCountry['troops']
type Field = Pick<ReturnType<typeof createBattlefield>, 'districts'>
type Footprint = (x: number, y: number) => boolean
export type DisasterView = { frame: DisasterFrame, troops: Troops }
type Shot = Arrow | Bolt | Shell
export type DisasterFrame = GameSnapshot & {
  beforeImpact?: BuildingCondition
  wave?: Footprint
  props?: readonly PropBlock[]
  pulled?: ReadonlyMap<Shot, Point>
}

function frontFrame(frame: GameSnapshot, level: Level) {
  const structures = [...level.buildings, ...level.towers]
  let city: ReturnType<typeof citySections> | undefined
  return (wave: Footprint, razed: boolean, complete: boolean): DisasterFrame => {
    const reached = (p: Point) => razed && complete || wave(p.x, p.y)
    const { fort } = level
    const { keepGate, cityWall } = frame
    // Keep troop offsets stable for flying units, mixed attacks and health bars.
    // Isolate the renderer's wall and building collapse clocks while the simulation tick is frozen.
    const result: DisasterFrame = { ...frame, wave, sessionId: ~frame.sessionId, beforeImpact: frame }
    // Check original anchors before projection, and only for blocks the camera draws.
    const blocks = level.terrain?.world?.props
    if (blocks?.length) result.props = blocks.map(block => ({
      ...block, get props() { return block.props.filter(p => !wave(p.x, p.y)) },
    }))
    if (razed || !level.town) result.guards = frame.guards.map(g => g.hp && reached(g) ? { ...g, hp: 0 } : g)
    if (!razed) return result
    result.hp = frame.hp.map((hp, i) => reached(structures[i]) ? 0 : hp)
    result.civilians = frame.civilians?.filter(p => !reached(p))
    if (fort) {
      result.wallHp = frame.wallHp.map((hp, i) => reached(fort.walls[i]) ? 0 : hp)
      if (keepGate && reached(fort.gate)) result.keepGate = { ...keepGate, hp: 0, breached: true }
    }
    if (level.cityWall && cityWall) {
      if (complete) result.cityWall = { ...cityWall, hp: cityWall.hp.map(() => 0), breached: true }
      else {
        const sections = city ??= citySections(level.cityWall)
        result.cityWall = { ...cityWall, hp: cityWall.hp.map((hp, i) => reached(sections[i]) ? 0 : hp) }
      }
    }
    if (complete) {
      result.arrows = []
      result.bolts = []
      result.shells = []
    }
    return result
  }
}

function waveFrame(impact: Scar, frame: GameSnapshot, site: Location, level: Level) {
  const razed = impact.destroyed?.includes(site.id) ?? hitBy(impact, site.x, site.y)
  const draw = frontFrame(frame, level)
  return (progress: number) => {
    const front = { ...impact, radius: progress * impact.radius }
    return draw((x, y) => hitBy(front, site.x + x, site.y + y), razed, progress === 1)
  }
}

function vortexFrame(impact: Scar, frame: GameSnapshot, site: Location, level: Level, trace: (x: number, y: number) => void) {
  const area = troopImpact(impact)
  const center = { ...area, x: impact.x - site.x, y: impact.y - site.y }
  const captured = (x: number, y: number) => {
    if (!hitBy(area, x + site.x, y + site.y)) return false
    trace(x + site.x, y + site.y)
    return true
  }
  const shots = new Map<Shot, Point>()
  function collect(shot: Shot, position: Point) {
    if (captured(position.x, position.y)) shots.set(shot, position)
  }
  for (const shot of frame.arrows) collect(shot, arrowPosition(shot, frame.tick))
  for (const shot of frame.bolts) collect(shot, boltPosition(shot, frame.tick))
  for (const shot of frame.shells) {
    if (shot.impact > frame.tick) collect(shot, shellPosition(shot, frame.tick, level.towers[shot.tower]))
  }
  const vulnerable = !level.town || (impact.destroyed?.includes(site.id) ?? hitBy(impact, site.x, site.y))
  const guards = frame.guards.map(g => g.hp && vulnerable && captured(g.x, g.y))
  const offsets: number[] = []
  for (let i = 0; i < frame.count * stride; i += stride) {
    if (captured(frame.data[i], frame.data[i + 1])) offsets.push(i)
  }
  const data = offsets.length ? frame.data.slice() : frame.data
  return (progress: number): DisasterFrame => {
    const pull = spiral(center, progress)
    for (const i of offsets) {
      const p = pull({ x: frame.data[i], y: frame.data[i + 1] })
      data[i] = p.x
      data[i + 1] = p.y
      data[i + 4] = -1
    }
    const pulled = new Map<Shot, Point>()
    for (const [shot, p] of shots) pulled.set(shot, pull(p))
    return { ...frame, data, pulled, guards: frame.guards.map((g, i) => guards[i] ? { ...g, ...pull(g) } : g) }
  }
}

function spiral(center: Point, progress: number) {
  const cosine = Math.cos(2 * Math.PI * progress) * (1 - progress)
  const sine = Math.sin(2 * Math.PI * progress) * (1 - progress)
  return (p: Point) => {
    const dx = p.x - center.x, dy = p.y - center.y
    return { x: center.x + dx * cosine - dy * sine, y: center.y + dx * sine + dy * cosine }
  }
}

function districts<T>(frame: GameSnapshot, site: Location, level: Level, field: Field,
  district: (snapshot: GameSnapshot, origin: Location, arena: Level) => (step: T) => DisasterFrame) {
  const primary = district(frame, site, level)
  const neighbors = frame.neighbors?.map(({ id, frame }) => {
    const entry = field.districts.get(id)
    return { id, draw: entry ? district(frame, entry.site, entry.level) : () => frame }
  })
  return (step: T) => {
    const current = primary(step)
    current.neighbors = neighbors?.map(({ id, draw }) => ({ id, frame: draw(step) }))
    return current
  }
}

// Build once per landing. Each visible troop and health bar checks only nearby craters.
function impactFront(landed: readonly Scar[]) {
  const size = Math.max(1, ...landed.map(s => s.radius))
  const nearby = segmentIndex(landed.map(s => ({ a: s, b: s, radius: s.radius })), 0, size)
  const razed = new Set(landed.flatMap(s => s.destroyed ?? []))
  function hit(x: number, y: number) {
    for (const { a } of nearby(x, y)) if (hitBy(a, x, y)) return true
    return false
  }
  return { hit, razed }
}

export function createImpactFrame(frame: GameSnapshot, site: Location, level: Level, field: Field, troops: Troops) {
  const project = districts(frame, site, level, field, (snapshot, origin, arena) => {
    const draw = frontFrame(snapshot, arena)
    return ({ hit, razed }: ReturnType<typeof impactFront>) =>
      draw((x, y) => hit(origin.x + x, origin.y + y), razed.has(origin.id), true)
  })
  return (landed: readonly Scar[]): DisasterView => {
    const front = impactFront(landed)
    return { frame: project(front), troops: troops.filter(p => !front.hit(p.x, p.y)) }
  }
}

export function createDisasterFrame(impact: Scar, frame: GameSnapshot, site: Location, level: Level,
  field: Field, troops: Troops) {
  const vortex = impact.spell === 'blackHole'
  const traces: Point[] = []
  const trace = (x: number, y: number) => {
    if (traces.length < 256) traces.push({ x, y })
  }
  function district(snapshot: GameSnapshot, origin: Location, arena: Level) {
    return vortex ? vortexFrame(impact, snapshot, origin, arena, trace) : waveFrame(impact, snapshot, origin, arena)
  }
  const project = districts(frame, site, level, field, district)
  const area = troopImpact(impact)
  const country = vortex ? troops.slice() : []
  const affected: number[] = []
  if (vortex) troops.forEach(({ x, y, erased }, i) => {
    if (erased !== undefined || !hitBy(area, x, y)) return
    trace(x, y)
    country[i] = { ...troops[i] }
    affected.push(i)
  })
  function draw(progress: number) {
    const current = project(progress)
    if (vortex) {
      const pull = spiral(impact, progress)
      for (const i of affected) {
        const p = pull(troops[i])
        country[i].x = p.x
        country[i].y = p.y
      }
      return { frame: current, troops: country }
    }
    const wave = { ...impact, radius: progress * impact.radius }
    return { frame: current, troops: troops.filter(p => !hitBy(wave, p.x, p.y)) }
  }
  draw.traces = traces
  return draw
}
