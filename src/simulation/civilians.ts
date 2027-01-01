import { districtAt } from '../city-wall.ts'
import { fortPoint, overlaps, protectedGround, worldPoint, type Wall } from '../fort.ts'
import { random } from '../random.ts'
import { advanceRun } from '../world-core.ts'
import type { CivilianSnapshot, GuardSnapshot, Point, Repair, Site } from '../world.ts'
import type { Attack } from '../content/units.ts'
import type { BorderGuard } from './specialists.ts'
import type { BattleInput } from './battle-input.ts'
import { civilianRepairs, type RepairJob } from './defense-support.ts'
import type { Barriers, Section } from './enclosures.ts'
import type { createGrid } from './grid.ts'
import { coincidentRetreatTurns, turns } from './navigation.ts'
import type { createDefenseRoutes } from './siege.ts'
import { repairInterval } from './support-rules.ts'

const size = 3
const danger = 56
const checkInterval = 6
const walkSpeed = .8
const runSpeed = 1.8
const reach = size + 5

type Troops = { grid: Pick<ReturnType<typeof createGrid>, 'within'>, units: Float32Array, count: number }
type Military = Troops & {
  defenders?: Troops, bounds: Pick<BattleInput, 'width' | 'height'>
  friendly: boolean, guards: readonly GuardSnapshot[], specs: BattleInput['unitSpecs']['settlement']
  alert: () => void
  strikeGuard: (index: number, attack: Attack, from: Point, role: number, source: BorderGuard) => void
  towerHit: (index: number, from: Point, amount?: number, indirect?: boolean) => void
  visible: (from: Point, x: number, y: number) => boolean
}
export type District = Point & { military: Military }
type Junction = Point & { id: number, exits: Junction[] }
type Resident = { -readonly [K in keyof CivilianSnapshot]: CivilianSnapshot[K] } & {
  home: Point
  destination?: Junction
  previous?: Junction
  goal?: Point
  wait: number
  threat?: Point
  job?: RepairJob
  route?: { face: Point, waypoint: Point }
  cursor: number
  stuck: number
}

function squared(a: Point, b: Point) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2
}

function streets(level: BattleInput) {
  const nodes = new Map<string, Junction>()
  function endpoint(p: Point) {
    const key = p.x + '/' + p.y
    let node = nodes.get(key)
    if (!node) {
      node = { x: p.x, y: p.y, id: nodes.size, exits: [] }
      nodes.set(key, node)
    }
    return node
  }
  const lanes = level.terrain?.streets?.map(({ a, b }) => {
    const from = endpoint(a), to = endpoint(b)
    from.exits.push(to)
    to.exits.push(from)
    return { from, to }
  }) ?? []
  return { lanes, nodes: [...nodes.values()] }
}

export function createCivilians(level: BattleInput, buildings: readonly Site[], hp: number[], budget: number[], barriers: Barriers,
  military: Military, routes: () => ReturnType<typeof createDefenseRoutes>) {
  let seed = level.seed ^ 0x5274c9
  let draw = random(seed)
  function roll(range: number) {
    // Draw the full 32-bit state so the next resident choice survives a reload.
    seed = draw(4294967296)
    return Math.floor(seed / 4294967296 * range)
  }
  const { lanes, nodes } = streets(level)
  const people: Resident[] = []
  const work = civilianRepairs(level, buildings, hp, budget, barriers)

  const own = { x: 0, y: 0, military }
  let districts: District[] = [own]

  function connect(neighbors: District[]) {
    const { width, height } = military.bounds
    districts = [own, ...neighbors.filter(n => Math.abs(n.x) <= (width + n.military.bounds.width) / 2 + danger
      && Math.abs(n.y) <= (height + n.military.bounds.height) / 2 + danger)]
  }

  function clear(from: Point, to: Point) {
    const { width, height } = military.bounds
    return Math.abs(to.x) + size <= width / 2 && Math.abs(to.y) + size <= height / 2
      && routes().clear(from.x, from.y, to, size)
  }

  function nearby(district: District, p: Point, range: number) {
    const { width, height } = district.military.bounds
    return Math.abs(p.x - district.x) <= width / 2 + range && Math.abs(p.y - district.y) <= height / 2 + range
  }

  function blockingBody(troops: Troops, district: District, p: Point, from?: Point) {
    if (!troops.count) return
    const { grid, units } = troops
    const x = p.x - district.x, y = p.y - district.y
    for (const i of grid.within(units, x, y, size, 'placement')) {
      const body = { x: units[i] + district.x, y: units[i + 1] + district.y }
      if (!from || squared(p, body) <= squared(from, body)) return body
    }
  }

  function blocker(p: Point, from?: Point) {
    for (const district of districts) {
      if (!nearby(district, p, size)) continue
      const { military } = district
      const body = blockingBody(military, district, p, from)
      if (body) return body
      const guards = military.defenders
      const guard = guards && blockingBody(guards, district, p, from)
      if (guard) return guard
    }
  }

  function space(p: Point, self?: Resident) {
    return !blocker(p, self) && !people.some(other => other !== self && other.diedAt === undefined && squared(p, other) < (2 * size) ** 2)
  }

  function place(id: number, tick: number): Resident | undefined {
    const site = (id + roll(buildings.length)) % buildings.length
    for (let attempt = 0; attempt < 24; attempt++) {
      const lane = attempt < 12 && lanes.length ? lanes[roll(lanes.length)] : undefined
      let p: Point
      if (lane) {
        const { from, to } = lane
        const part = .1 + roll(81) / 100
        p = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }
      } else {
        const i = (site + Math.floor(attempt / 6)) % buildings.length
        const angle = roll(360) * Math.PI / 180
        const offset = level.sites[i].radius + size + 3 + roll(20)
        p = { x: buildings[i].x + offset * Math.cos(angle), y: buildings[i].y + offset * Math.sin(angle) }
      }
      if (!clear(p, p) || !space(p)) continue
      return { ...p, home: p, destination: lane?.to, previous: lane?.from, wait: tick + roll(30),
        facing: Math.PI / 2, runPhase: -1, activity: 'idle', cursor: id, stuck: 0 }
    }
  }

  const population = Math.min(12, 2 + Math.ceil(buildings.length / 2))
  for (let i = 0; i < population; i++) {
    const resident = place(i, 0)
    if (resident) people.push(resident)
  }

  function occupies(wall: Wall, geometry: Section['geometry']) {
    return people.some(p => p.diedAt === undefined && overlaps(wall, p.x, p.y, size, geometry))
  }

  function hit(x: number, y: number, cx: number, cy: number, range: number, tick: number) {
    let killed = false
    for (const p of people) {
      if (p.diedAt !== undefined || (cx - p.x) ** 2 + (cy - p.y) ** 2 > (range + size) ** 2
        || !barriers.clearPath(x, y, p, 0)) continue
      p.diedAt = tick
      p.activity = 'dead'
      p.runPhase = -1
      p.job = undefined
      killed = true
    }
    return killed
  }

  function hostileGuards(other: Military) {
    return military.friendly !== other.friendly ? other.defenders : undefined
  }

  function nearest(p: Point, range: number) {
    let best = Infinity, found: Point | undefined
    function consider({ grid, units }: Troops, { x, y }: District) {
      for (const i of grid.within(units, p.x - x, p.y - y, range, 'body')) {
        const d = (units[i] + x - p.x) ** 2 + (units[i + 1] + y - p.y) ** 2
        if (d >= best) continue
        best = d
        found = { x: units[i] + x, y: units[i + 1] + y }
      }
    }
    for (const district of districts) {
      if (!nearby(district, p, range)) continue
      if (!military.friendly && district.military.count) consider(district.military, district)
      const guards = hostileGuards(district.military)
      if (guards) consider(guards, district)
    }
    return found
  }

  function enteringGate(p: Point, to: Point) {
    for (const i of barriers.gates) {
      const w = barriers.sections[i]
      if (barriers.hp[i] && !barriers.solid(i) && overlaps(w, to.x, to.y, size, w.geometry)
        && !overlaps(w, p.x, p.y, size, w.geometry)) return true
    }
    return false
  }

  function move(p: Resident, goal: Point, pace: number, wartime: boolean, yielding: boolean) {
    const dx = goal.x - p.x, dy = goal.y - p.y
    const length = Math.hypot(dx, dy)
    if (!length) return false
    const step = yielding ? pace : Math.min(length, pace)
    for (const [cos, sin] of yielding ? coincidentRetreatTurns : turns) {
      const x = p.x + (dx * cos - dy * sin) * step / length
      const y = p.y + (dy * cos + dx * sin) * step / length
      const to = { x, y }
      if (!yielding && squared(to, goal) >= length * length) continue
      if (!clear(p, to) || (wartime && enteringGate(p, to)) || !space(to, p)) continue
      p.facing = Math.atan2(y - p.y, x - p.x)
      p.runPhase = advanceRun(p.runPhase, step, .6)
      p.x = x
      p.y = y
      p.activity = pace === runSpeed ? 'flee' : 'walk'
      return true
    }
    return false
  }

  function wander(p: Resident, tick: number) {
    if (tick < p.wait) return
    const node = p.destination
    if (node) {
      if (squared(p, node) < .001) {
        const exits = node.exits.filter(n => n !== p.previous)
        p.goal = undefined
        p.previous = node
        p.destination = exits.length ? exits[roll(exits.length)] : node.exits[0]
        p.wait = tick + roll(40)
        return
      }
      if (!p.goal || squared(p, p.goal) < .001) {
        p.goal = clear(p, node) ? node : routes().mixedApproach(p.x, p.y, node, size, { range: { min: 0, max: 5 } }) ?? node
      }
      return p.goal
    }
    if (p.goal && squared(p, p.goal) < .001) {
      p.goal = undefined
      p.wait = tick + 20 + roll(70)
      return
    }
    if (!p.goal) {
      const angle = roll(360) * Math.PI / 180
      p.goal = { x: p.home.x + Math.cos(angle) * 24, y: p.home.y + Math.sin(angle) * 24 }
    }
    return p.goal
  }

  function leaveGate(p: Resident) {
    for (const i of barriers.gates) {
      const w = barriers.sections[i]
      if (!barriers.hp[i] || barriers.solid(i) || !overlaps(w, p.x, p.y, size, w.geometry)) continue
      const local = fortPoint(w, p.x, p.y, w.geometry)
      const delta = w.vertical ? local.x - w.x : local.y - w.y
      const threat = p.threat && fortPoint(w, p.threat.x, p.threat.y, w.geometry)
      const side = threat ? (w.vertical ? w.x - threat.x : w.y - threat.y) : delta
      const offset = side < 0 ? -18 : 18
      return worldPoint(w, w.x + (w.vertical ? offset : 0), w.y + (w.vertical ? 0 : offset), w.geometry)
    }
  }

  function approach(p: Resident, job: RepairJob) {
    const range = { min: 0, max: job.radius + reach }
    const faces = job.faces ?? [job.site]
    const first = faces.length > 1 && squared(p, faces[1]) < squared(p, faces[0]) ? 1 : 0
    for (let i = 0; i < faces.length; i++) {
      const goal = faces[(first + i) % faces.length]
      // Don't flood the whole approach grid for a job across an unbreached ring.
      // An occupied threshold stays open only to let the current bodies out.
      if (level.fort && !barriers.breached.keep
        && protectedGround(level, p.x, p.y, 0) !== protectedGround(level, goal.x, goal.y, 0)) continue
      if (level.cityWall && !(barriers.connectedZones(districtAt(level.cityWall, p.x, p.y))
        & districtAt(level.cityWall, goal.x, goal.y))) continue
      const waypoint = routes().mixedApproach(p.x, p.y, goal, size, { range })
      if (waypoint) return { waypoint, face: goal }
    }
  }

  function repair(p: Resident, id: number, tick: number, repairs: readonly Repair[]) {
    const pulse = tick % repairInterval === 0
    const search = (tick + id * 7) % 30 === 0
    if (!p.job && search) {
      const job = work.next(p.cursor++)
      if (job && work.damaged(job) && !people.some(other => other.job === job)) {
        p.job = job
        p.route = undefined
      }
    }
    const job = p.job
    if (!job) return
    const check = search || pulse || (tick + id) % checkInterval === 0
    if (!work.damaged(job) || (check && nearest(job.site, danger + job.radius))) {
      p.job = undefined
      return
    }

    const face = p.route?.face
    if (face && squared(p, face) <= (job.radius + reach) ** 2) {
      const angle = Math.atan2(face.y - p.y, face.x - p.x)
      const edge = job.radius ? {
        x: face.x - Math.cos(angle) * (job.radius + .5),
        y: face.y - Math.sin(angle) * (job.radius + .5),
      } : face
      if (routes().clear(p.x, p.y, edge, .1)) {
        p.activity = 'repair'
        p.facing = angle
        p.runPhase = -1
        if (pulse) work.pulse(job, repairs)
        return
      }
    }
    if (!p.route || squared(p, p.route.waypoint) < .001) p.route = approach(p, job)
    if (!p.route) p.job = undefined
    return p.route?.waypoint
  }

  function advance(tick: number, wartime: boolean, repairs: readonly Repair[]) {
    if (wartime && tick % 30 === 1) work.refresh()
    const enemies = districts.some(d => !military.friendly && d.military.count || hostileGuards(d.military))
    for (const [id, p] of people.entries()) {
      if (p.diedAt !== undefined) {
        if (!wartime) {
          const restored = place(id, tick)
          if (restored) people[id] = restored
        }
        continue
      }
      if (!enemies) p.threat = undefined
      else if ((tick + id) % checkInterval === 0 || (tick % repairInterval === 0 && p.job)) p.threat = nearest(p, danger)
      const gate = wartime && leaveGate(p)
      const body = blocker(p)
      if (!wartime || p.threat || gate || body) p.job = undefined
      if (wartime || p.threat || body) p.goal = undefined
      let goal: Point | undefined
      const avoid = body ?? p.threat
      if (gate && !body) goal = gate
      else if (avoid) {
        const dx = p.x - avoid.x, dy = p.y - avoid.y
        goal = { x: p.x + (dx || dy ? dx : runSpeed), y: p.y + dy }
      } else if (!wartime) goal = wander(p, tick)
      else {
        goal = repair(p, id, tick, repairs)
        if (!goal && p.job) continue
      }
      if (goal && move(p, goal, gate || avoid ? runSpeed : walkSpeed, wartime, !!body)) {
        p.stuck = 0
        continue
      }
      p.activity = p.threat ? 'flee' : 'idle'
      p.runPhase = -1
      if (goal && ++p.stuck >= 12) {
        p.stuck = 0
        p.job = p.goal = undefined
        if (p.previous) [p.previous, p.destination] = [p.destination, p.previous]
        p.wait = tick + roll(30)
      }
    }
  }

  function snapshot(): CivilianSnapshot[] {
    return people.map(({ x, y, facing, runPhase, activity, diedAt }) =>
      ({ x, y, facing, runPhase, activity, ...(diedAt !== undefined && { diedAt }) }))
  }

  // Junctions link the entire street graph, and jobs reference shared health and repair budgets.
  function save() {
    const residents = people.map(({ destination, previous, job, goal, route, ...person }) => ({
      ...person,
      destination: destination?.id, previous: previous?.id,
      goal: goal && { x: goal.x, y: goal.y },
      route: job && route && { face: { x: route.face.x, y: route.face.y }, waypoint: { x: route.waypoint.x, y: route.waypoint.y } },
      job: job && work.jobs.indexOf(job),
    }))
    return { seed, residents, repairs: work.save() }
  }

  function restore(saved: ReturnType<typeof save>) {
    seed = saved.seed
    draw = random(seed)
    work.restore(saved.repairs)
    people.length = 0
    for (const { destination, previous, job, ...person } of saved.residents) {
      people.push({ ...person, destination: destination === undefined ? undefined : nodes[destination],
        previous: previous === undefined ? undefined : nodes[previous], job: job === undefined ? undefined : work.jobs[job] })
    }
  }

  return { connect, advance, snapshot, save, restore, hit, occupies }
}
