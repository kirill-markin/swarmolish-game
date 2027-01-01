import { citySections } from '../city-wall.ts'
import type { Location } from '../generation/campaign.ts'
import { hitBy, troopImpact, type Scar } from '../generation/scars.ts'
import { arrowPosition, boltPosition, shellPosition } from '../projectile-position.ts'
import type { createBattlefield } from '../world-battles.ts'
import { stride, type Arrow, type Bolt, type GameSnapshot, type Level, type Point, type Shell } from '../world.ts'
import type { OpenCountry } from './strays.ts'

type Troops = OpenCountry['troops']
export type DisasterView = { frame: DisasterFrame, troops: Troops }
type Shot = Arrow | Bolt | Shell
export type DisasterFrame = GameSnapshot & {
  wave?: (x: number, y: number) => boolean
  pulled?: ReadonlyMap<Shot, Point>
}

function waveFrame(impact: Scar, frame: GameSnapshot, site: Location, level: Level) {
  const razed = impact.destroyed?.includes(site.id) ?? hitBy(impact, site.x, site.y)
  const structures = [...level.buildings, ...level.towers]
  const city = razed && level.cityWall && citySections(level.cityWall)
  return (progress: number): DisasterFrame => {
    const front = { ...impact, radius: progress * impact.radius }
    const wave = (x: number, y: number) => hitBy(front, site.x + x, site.y + y)
    const reached = (p: Point) => wave(p.x, p.y) || razed && progress === 1
    const { fort } = level
    const { keepGate, cityWall } = frame
    // Keep troop offsets stable for flying units, mixed attacks and health bars.
    // Isolate the renderer's wall and building collapse clocks while the simulation tick is frozen.
    const result: DisasterFrame = { ...frame, wave, sessionId: ~frame.sessionId }
    if (razed || !level.town) result.guards = frame.guards.map(g => g.hp && reached(g) ? { ...g, hp: 0 } : g)
    if (!razed) return result
    result.hp = frame.hp.map((hp, i) => reached(structures[i]) ? 0 : hp)
    result.civilians = frame.civilians?.filter(p => !reached(p))
    if (fort) {
      result.wallHp = frame.wallHp.map((hp, i) => reached(fort.walls[i]) ? 0 : hp)
      if (keepGate && reached(fort.gate)) result.keepGate = { ...keepGate, hp: 0, breached: true }
    }
    if (city && cityWall) result.cityWall = { ...cityWall, hp: cityWall.hp.map((hp, i) => reached(city[i]) ? 0 : hp) }
    return result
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

export function createDisasterFrame(impact: Scar, frame: GameSnapshot, site: Location, level: Level,
  field: Pick<ReturnType<typeof createBattlefield>, 'districts'>, troops: Troops) {
  const vortex = impact.spell === 'blackHole'
  const traces: Point[] = []
  const trace = (x: number, y: number) => {
    if (traces.length < 256) traces.push({ x, y })
  }
  function district(snapshot: GameSnapshot, origin: Location, arena: Level) {
    return vortex ? vortexFrame(impact, snapshot, origin, arena, trace) : waveFrame(impact, snapshot, origin, arena)
  }
  const primary = district(frame, site, level)
  const neighbors = frame.neighbors?.map(({ id, frame }) => {
    const entry = field.districts.get(id)
    return { id, draw: entry ? district(frame, entry.site, entry.level) : () => frame }
  })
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
    const current = primary(progress)
    current.neighbors = neighbors?.map(({ id, draw }) => ({ id, frame: draw(progress) }))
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
