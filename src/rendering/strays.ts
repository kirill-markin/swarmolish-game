import { advanceRun, type Rest } from '../world-core.ts'
import { inWizardRange } from '../wizard.ts'
import { unitCatalogs, unitFor, type UnitSlot } from '../content/units.ts'
import type { GameCommand, IdleTroop } from '../simulation/worker-protocol.ts'
import type { Kingdom } from '../generation/campaign.ts'
import { worldStep, type WorldGrid } from '../generation/world-grid.ts'
import type { Race } from '../content/races.ts'
import { crowdGap, firstIdleTick, idleRadius, idleStep, nextActivity, restPose, type Activity } from '../simulation/idle.ts'
import { createStroke } from '../simulation/stroke.ts'
import { eraserRadius, stepMs, vanishTicks, type Brush, type Point, type Tool } from '../world.ts'
import { direction } from './troop.ts'

export type OpenCountry = {
  wizard?: import('../input/wand.ts').WizardPose
  origin: Point
  race: Race
  troops: readonly Pick<Stray, 'x' | 'y' | 'born' | 'id' | 'rest' | 'erased' | 'slot' | 'facing' | 'phase'>[]
}

type Placement = Point & { slot: UnitSlot, radius: number, reservation?: number }

type Stray = Point & {
  slot: UnitSlot, radius: number, born: number, erased?: number, first: number
  id: number, activity?: Activity, rest?: Rest, home: Point, neighbors: Set<Stray>, room: boolean, facing: number, phase: number
}

// Open country has no combat grid. Store only accepted placements in absolute world coordinates.
export function createStrays(report: (error: Error) => void, blocked: (point: Point) => boolean, send: (cmd: GameCommand) => void,
  summoned: (name: string) => void, grid: WorldGrid) {
  let world: Kingdom | undefined
  let wizard: Point | undefined
  let playing = true
  let race: Race
  let tool: Tool | undefined
  const troops: Stray[] = []
  const idleAngles: number[] = []
  let nextId = 0, lastWalk = 0, tick = 0
  let nextRequest = 0
  const placements = new Set<Placement>()
  let pending: (() => void)[] = []
  function finish(placement: Placement, ticks?: number) {
    placements.delete(placement)
    const { slot, reservation } = placement
    if (reservation !== undefined) send({ type: 'finish-summon', slot, request: reservation, ticks })
  }
  function setWizard(point: Point) {
    wizard = point
    for (const request of placements) if (!inWizardRange(point, request)) finish(request)
    const now = performance.now()
    for (const troop of troops) {
      if (troop.erased === undefined && !inWizardRange(point, troop)) troop.erased = now
    }
  }
  function reserve(placement: Placement) {
    return new Promise<boolean>(resolve => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = ({ data }) => {
        port1.close()
        resolve(data)
      }
      placement.reservation = ++nextRequest
      send({ type: 'summon', slot: placement.slot, request: placement.reservation, reply: port2 })
    })
  }
  const stroke = createStroke(point => {
    if (tool === undefined || tool === 'eraser' || (wizard && !inWizardRange(wizard, point))) return
    const slot = tool
    const { name, body: { radius }, spawnCooldownTicks } = unitFor(race, slot)
    const request = { x: point.x, y: point.y, slot, radius }
    const overlaps = (other: Point & { radius: number }) =>
      (point.x - other.x) ** 2 + (point.y - other.y) ** 2 < (radius + other.radius) ** 2
    placements.add(request)
    const probe = () => {
      if (!placements.has(request) || blocked(point)) {
        placements.delete(request)
        return
      }
      void world!.openGround(point, radius).then(async open => {
        if (!open || !placements.has(request)) return
        if (spawnCooldownTicks) {
          if (troops.some(t => t.erased === undefined && t.slot === slot && overlaps(t))) return
          if (!await reserve(request) || !placements.has(request)) return
        }
        const replaced = troops.filter(t => t.erased === undefined && overlaps(t))
        if (replaced.some(t => t.slot === slot)) return finish(request)
        // Only a successful placement supersedes earlier samples, regardless of reply order.
        for (const earlier of placements) {
          if (earlier === request) break
          if (overlaps(earlier)) finish(earlier)
        }
        const born = performance.now()
        for (const troop of replaced) troop.erased = born
        const id = ++nextId
        const troop: Stray = { ...point, born, radius, slot, id, first: firstIdleTick(id, tick), home: point, neighbors: new Set(),
          room: false, facing: 3, phase: -1 }
        // Only neighbors whose walking circles overlap can ever meet.
        for (const other of troops) {
          if (other.erased !== undefined || Math.hypot(point.x - other.home.x, point.y - other.home.y) >
            2 * idleRadius + radius + other.radius + 2) continue
          troop.neighbors.add(other)
          other.neighbors.add(troop)
        }
        troops.push(troop)
        finish(request, spawnCooldownTicks)
        summoned(name)
        void world!.openGround(point, radius + idleRadius + 1).then(room => { troop.room = room }).catch(report)
      }).finally(() => placements.delete(request)).catch(report)
    }
    if (world) probe()
    else pending.push(probe)
  })
  function cancelSpawns() {
    for (const request of placements) finish(request)
    pending = []
    stroke.stop()
  }

  let erasedByBrush = 0
  function erase(point: Point) {
    if (wizard && !inWizardRange(wizard, point)) return
    for (const request of placements) {
      if (Math.hypot(point.x - request.x, point.y - request.y) <= eraserRadius) finish(request)
    }
    for (const troop of troops) {
      if (troop.erased !== undefined || Math.hypot(point.x - troop.x, point.y - troop.y) > eraserRadius) continue
      troop.erased = performance.now()
      erasedByBrush++
    }
  }

  function wander(time: number) {
    if (time - lastWalk < stepMs) return
    lastWalk = time - (time - lastWalk) % stepMs
    tick++
    for (const troop of troops) {
      if (troop.erased !== undefined || (tick < troop.first && troop.neighbors.size && !troop.activity)) continue
      const phase = troop.phase
      troop.phase = -1
      let activity = troop.activity
      if (!activity || tick >= activity.until) {
        idleAngles.length = 0
        if (troop.room && troop.neighbors.size >= 2) {
          for (const other of troop.neighbors) {
            if (other.erased !== undefined) continue
            const dx = other.x - troop.x, dy = other.y - troop.y
            if (dx * dx + dy * dy <= (troop.radius + other.radius + crowdGap) ** 2) idleAngles.push(Math.atan2(dy, dx))
          }
        }
        activity = troop.activity = nextActivity(troop.home, troop, troop.id, tick, activity, 'troop', idleAngles)
      }
      troop.rest = restPose(activity, tick)
      const goal = activity.walk
      if (!troop.room || !goal || tick < activity.start) continue
      const step = idleStep(troop.x, troop.y, goal)
      if (!step) continue
      const { x, y } = step
      let blocked = false
      for (const other of troop.neighbors) {
        if (other.erased === undefined && (x - other.x) ** 2 + (y - other.y) ** 2 < (troop.radius + other.radius) ** 2) {
          blocked = true
          break
        }
      }
      if (blocked) {
        activity.walk = undefined
        continue
      }
      troop.facing = direction(Math.atan2(y - troop.y, x - troop.x))
      troop.x = x
      troop.y = y
      troop.phase = advanceRun(phase, step.length, unitFor(race, troop.slot).runPhasePerUnit)
      if (wizard && !inWizardRange(wizard, troop)) troop.erased = time
    }
  }

  function detach(troop: Stray) {
    for (const other of troop.neighbors) other.neighbors.delete(troop)
  }

  let departing: (IdleTroop & { facing: number })[] = []
  let joining = false
  function regroup(near: (center: Point, margin: number) => boolean) {
    if (joining || !playing || !troops.length) return
    const nearby = new Map<number, boolean>()
    const candidates: IdleTroop[] = []
    for (const { id, slot, x, y, erased } of troops) {
      if (erased !== undefined) continue
      const cell = grid.gridIndex(x, y)
      if (!nearby.has(cell)) nearby.set(cell, near(grid.gridPoint(cell), worldStep / 2))
      if (!nearby.get(cell)) continue
      candidates.push({ id, slot, x, y })
    }
    if (!candidates.length) return
    joining = true
    send({ type: 'join', troops: candidates })
  }

  function joined(ids: number[]) {
    joining = false
    if (!ids.length) return
    const accepted = new Set(ids)
    departing = departing.filter(troop => !accepted.has(troop.id))
    let kept = 0
    for (const troop of troops) {
      if (accepted.has(troop.id)) detach(troop)
      else troops[kept++] = troop
    }
    troops.length = kept
  }

  function advance(time: number, paused: boolean) {
    if (!troops.length) return
    if (playing && !paused) wander(time)
    let kept = 0
    for (const troop of troops) {
      if (troop.erased !== undefined && time - troop.erased >= vanishTicks * stepMs) detach(troop)
      else troops[kept++] = troop
    }
    troops.length = kept
  }

  return {
    connect(kingdom: Kingdom) {
      world = kingdom
      for (const probe of pending) probe()
      pending = []
    },
    equip(next: Race) {
      departing = []
      if (race && race !== next) {
        for (const request of placements) finish(request)
        for (const troop of troops) {
          if (troop.slot === unitCatalogs[race].opening.starter) troop.slot = unitCatalogs[next].opening.starter
          troop.radius = unitFor(next, troop.slot).body.radius
        }
      }
      race = next
    },
    move(active: boolean) {
      if (playing && !active) {
        cancelSpawns()
        for (const { id, x, y, slot, facing, erased } of troops) {
          if (erased === undefined) departing.push({ id, x, y, slot, facing })
        }
        troops.length = 0
      }
      playing = active
    },
    // A pending join can still move a troop into combat before the zoom-out reply.
    takeDepartures() {
      const result = departing
      departing = []
      return result
    },
    get troops(): readonly Stray[] { return troops },
    recallAll() {
      cancelSpawns()
      const now = performance.now()
      for (const troop of troops) troop.erased ??= now
    },
    sample(point: Brush, selected: Tool | undefined) {
      erasedByBrush = 0
      tool = selected
      stroke.setEraser(tool === 'eraser' ? erase : undefined)
      stroke.sample(point)
      return erasedByBrush
    },
    stop: stroke.stop, advance, regroup, joined, setWizard,
  }
}
