import { advanceRun, type Rest } from '../world-core.ts'
import { inWizardRange, magicRange } from '../wizard.ts'
import { armyUnitFor, unitCatalogs, type UnitDefinition, type UnitSlot } from '../content/units.ts'
import type { GameCommand, IdleTroop } from '../simulation/worker-protocol.ts'
import type { Kingdom } from '../generation/campaign.ts'
import { hitBy, type Scar } from '../generation/scars.ts'
import { worldStep, type WorldGrid } from '../generation/world-grid.ts'
import type { Race } from '../content/races.ts'
import { crowdGap, firstIdleTick, idleRadius, idleStep, nextActivity, restPose, type Activity } from '../simulation/idle.ts'
import { brushSpread, createStroke } from '../simulation/stroke.ts'
import { eraserRadius, stepMs, summonTicks, vanishTicks, type Brush, type Level, type Point, type Tool } from '../world.ts'
import { direction } from './troop.ts'

export type OpenCountry = {
  wizard?: import('../input/wand.ts').WizardPose
  origin: Point
  race: Race
  troops: readonly Pick<Stray, 'x' | 'y' | 'born' | 'id' | 'rest' | 'erased' | 'slot' | 'facing' | 'phase'>[]
}

type Placement = Point & { slot: UnitSlot, radius: number, reservation?: number }

type Stray = Point & {
  slot: UnitSlot, radius: number, colossus: boolean, born: number, erased?: number, first: number
  id: number, activity?: Activity, rest?: Rest, home: Point, neighbors: Set<Stray>, room: boolean, facing: number, phase: number
}

// Open country has no combat grid. Store only accepted placements in absolute world coordinates.
export function createStrays(report: (error: Error) => void, blocked: (point: Point) => boolean, send: (cmd: GameCommand) => void,
  summoned: (name: string) => void, grid: WorldGrid) {
  let world: Kingdom | undefined
  let abilities: Level['abilities']
  let wizard: Point | undefined
  let playing = true
  let race: Race
  let tool: Tool | undefined
  const troops: Stray[] = []
  const idleAngles: number[] = []
  let nextId = 0, lastWalk = 0, tick = 0
  let nextRequest = 0
  let shoreRevision = 0
  const placements = new Set<Placement>()
  let pending: (() => void)[] = []
  function finish(placement: Placement, placed?: number, ticks?: number) {
    placements.delete(placement)
    const { slot, reservation } = placement
    if (reservation !== undefined) send({ type: 'finish-summon', slot, request: reservation, placed, ticks })
  }
  function restricted(slot: UnitSlot) {
    const spec = armyUnitFor(race, slot)
    return !!(spec.summonLimits || spec.spawnCooldownTicks)
  }
  function dismiss(troop: Stray, time: number) {
    if (troop.erased !== undefined) return
    troop.erased = time
    if (restricted(troop.slot)) send({ type: 'leave-country', id: troop.id })
  }
  function setWizard(point: Point) {
    wizard = point
    for (const request of placements) if (!inWizardRange(point, request, abilities)) finish(request)
    const now = performance.now()
    let dismissed = false
    for (const troop of troops) {
      if (troop.erased !== undefined || inWizardRange(point, troop, abilities)) continue
      dismiss(troop, now)
      dismissed = true
    }
    if (!playing && dismissed) removeErased(now)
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
  function place(point: Point, home: Point, slot: UnitSlot, spec: UnitDefinition, room: boolean, born: number): Stray {
    const id = ++nextId
    return { ...point, born, radius: spec.body.radius, slot, id, colossus: spec.art === 'legendary',
      first: firstIdleTick(id, tick), home: { ...home }, neighbors: new Set(),
      room, facing: 3, phase: -1 }
  }

  function link(troop: Stray, other: Stray) {
    if (troop.colossus || other.colossus || other.erased !== undefined) return
    if (Math.hypot(troop.home.x - other.home.x, troop.home.y - other.home.y) >
      2 * idleRadius + troop.radius + other.radius + 2) return
    troop.neighbors.add(other)
    other.neighbors.add(troop)
  }

  function save() {
    const data = new Float64Array(6 * troops.reduce((n, t) => n + Number(t.erased === undefined), 0))
    let i = 0
    for (const troop of troops) {
      if (troop.erased !== undefined) continue
      data[i++] = troop.x
      data[i++] = troop.y
      data[i++] = troop.slot
      data[i++] = troop.home.x
      data[i++] = troop.home.y
      data[i++] = Number(troop.room)
    }
    return data
  }

  function restore(data: Float64Array) {
    if (troops.length || data.length % 6) throw new Error('Invalid open-country formation.')
    resettle(data)
  }

  function resettle(data: Float64Array) {
    if (!data.length) return
    const largest = Math.max(...Object.values(unitCatalogs).flatMap(catalog => catalog.order.map(spec => spec.body.radius)))
    const side = 2 * (idleRadius + largest + 1)
    const cells = new Map<number, Stray[]>()
    function index(troop: Stray) {
      const { home } = troop
      const key = Math.floor(home.x / side) * 65536 + Math.floor(home.y / side)
      const cell = cells.get(key)
      if (cell) cell.push(troop)
      else cells.set(key, [troop])
    }
    for (const troop of troops) index(troop)
    const returning: Pick<IdleTroop, 'id' | 'slot'>[] = []
    const born = performance.now() - summonTicks * stepMs
    for (let i = 0; i < data.length; i += 6) {
      const slot = data[i + 2] as UnitSlot
      const home = { x: data[i + 3], y: data[i + 4] }
      const point = { x: data[i], y: data[i + 1] }
      if (wizard && !inWizardRange(wizard, point, abilities)) continue
      const troop = place(point, home, slot, armyUnitFor(race, slot), !!data[i + 5], born)
      const key = Math.floor(home.x / side) * 65536 + Math.floor(home.y / side)
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) {
        const nearby = cells.get(key + x * 65536 + y)
        if (nearby) for (const other of nearby) link(troop, other)
      }
      index(troop)
      troops.push(troop)
      if (restricted(slot)) returning.push({ id: troop.id, slot })
    }
    if (returning.length) send({ type: 'restore-country', troops: returning })
  }

  const stroke = createStroke(point => {
    if (tool === undefined || tool === 'eraser' || (wizard && !inWizardRange(wizard, point, abilities))) return
    const slot = tool
    const spec = armyUnitFor(race, slot)
    const { name, body: { radius }, spawnCooldownTicks } = spec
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
        if (restricted(slot)) {
          if (troops.some(t => t.erased === undefined && t.slot === slot && overlaps(t))) return
          if (!await reserve(request) || !placements.has(request)) return
        }
        const replaced = troops.filter(t => t.erased === undefined && overlaps(t))
        if (point.automatic && replaced.length || replaced.some(t => t.slot === slot)) return finish(request)
        // Only a successful placement supersedes earlier samples, regardless of reply order.
        for (const earlier of placements) {
          if (earlier === request) break
          if (overlaps(earlier)) finish(earlier)
        }
        const born = performance.now()
        for (const troop of replaced) dismiss(troop, born)
        const troop = place(point, point, slot, spec, false, born)
        for (const other of troops) link(troop, other)
        troops.push(troop)
        finish(request, troop.id, spawnCooldownTicks)
        summoned(name)
        if (troop.colossus) return
        const revision = shoreRevision
        void world!.openGround(point, radius + idleRadius + 1).then(room => {
          if (revision === shoreRevision) troop.room = room
        }).catch(report)
      }).finally(() => placements.delete(request)).catch(report)
    }
    if (world) probe()
    else pending.push(probe)
  }, () => tool === undefined || tool === 'eraser' ? 0 : brushSpread(abilities, armyUnitFor(race, tool).body.radius))
  function cancelSpawns() {
    for (const request of placements) finish(request)
    pending = []
    stroke.stop()
  }

  let erasedByBrush = 0
  function erase(point: Point) {
    if (wizard && !inWizardRange(wizard, point, abilities)) return
    for (const request of placements) {
      if (Math.hypot(point.x - request.x, point.y - request.y) <= eraserRadius) finish(request)
    }
    for (const troop of troops) {
      if (troop.erased !== undefined || Math.hypot(point.x - troop.x, point.y - troop.y) > eraserRadius) continue
      dismiss(troop, performance.now())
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
      if ((!troop.room && !troop.colossus) || !goal || tick < activity.start) continue
      const step = idleStep(troop.x, troop.y, goal)
      if (!step) continue
      const { x, y } = step
      if (troop.colossus && grid.gridIndex(x, y) < 0) continue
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
      troop.phase = advanceRun(phase, step.length, armyUnitFor(race, troop.slot).runPhasePerUnit)
      if (wizard && !inWizardRange(wizard, troop, abilities)) dismiss(troop, time)
    }
  }

  function detach(troop: Stray) {
    for (const other of troop.neighbors) other.neighbors.delete(troop)
  }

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
    let kept = 0
    for (const troop of troops) {
      if (accepted.has(troop.id)) detach(troop)
      else troops[kept++] = troop
    }
    troops.length = kept
  }

  function removeErased(through: number) {
    let kept = 0
    for (const troop of troops) {
      if (troop.erased !== undefined && troop.erased <= through) detach(troop)
      else troops[kept++] = troop
    }
    troops.length = kept
  }

  function advance(time: number, paused: boolean) {
    if (!playing || !troops.length) return
    if (!paused) wander(time)
    removeErased(time - vanishTicks * stepMs)
  }

  return {
    resettle,
    catastrophe(impact: Scar) {
      cancelSpawns()
      if (impact.spell === 'moonfall') shoreRevision++
      const losses = new Map<UnitSlot, number>()
      const now = performance.now()
      for (const troop of troops) {
        if (troop.erased !== undefined) continue
        if (!hitBy(impact, troop.x, troop.y)) {
          if (troop.room && impact.spell === 'moonfall' &&
            (troop.home.x - impact.x) ** 2 + (troop.home.y - impact.y) ** 2 <=
            (impact.radius + idleRadius + troop.radius + 1) ** 2) troop.room = false
          continue
        }
        dismiss(troop, now)
        losses.set(troop.slot, (losses.get(troop.slot) ?? 0) + 1)
      }
      removeErased(now)
      return losses
    },
    connect(kingdom: Kingdom) {
      world = kingdom
      for (const probe of pending) probe()
      pending = []
    },
    get range() { return magicRange(abilities) },
    equip(next: Race, learned?: Level['abilities']) {
      abilities = learned
      if (race && race !== next) {
        for (const request of placements) finish(request)
        for (const troop of troops) {
          if (troop.slot === unitCatalogs[race].opening.starter) troop.slot = unitCatalogs[next].opening.starter
          troop.radius = armyUnitFor(next, troop.slot).body.radius
        }
      }
      race = next
    },
    move(active: boolean) {
      if (playing && !active) {
        cancelSpawns()
        removeErased(performance.now())
      }
      playing = active
    },
    get troops(): readonly Stray[] { return troops },
    recallAll() {
      cancelSpawns()
      const now = performance.now()
      for (const troop of troops) dismiss(troop, now)
    },
    sample(point: Brush, selected: Tool | undefined) {
      erasedByBrush = 0
      tool = selected
      stroke.setEraser(tool === 'eraser' ? erase : undefined)
      stroke.sample(point)
      return erasedByBrush
    },
    stop: stroke.stop, advance, regroup, joined, setWizard, save, restore,
  }
}
