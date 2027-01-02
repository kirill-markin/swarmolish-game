import { advanceRun, healthBarTicks, type Rest } from '../world-core.ts'
import { inWizardRange, magicRange } from '../wizard.ts'
import type { Presence } from '../town-presence.ts'
import { armyUnitFor, swapArmySlot, unitCatalogs, type UnitDefinition, type UnitContentId, type UnitSlot } from '../content/units.ts'
import { addCount, type Counts } from '../battle-counts.ts'
import { trainUnit } from '../progression.ts'
import type { GameCommand } from '../simulation/worker-save.ts'
import type { IdleTroop } from '../simulation/worker-protocol.ts'
import type { GuardianParcel, Kingdom } from '../generation/campaign.ts'
import { hitByAny, type Scar } from '../generation/scars.ts'
import { worldStep, type WorldGrid } from '../generation/world-grid.ts'
import { crowdGap, firstIdleTick, idleRadius, idleStep, nextActivity, restPose, type Activity } from '../simulation/idle.ts'
import { brushSpread, createStroke } from '../simulation/stroke.ts'
import { iceBlocks, measurePath, pushFromIce } from '../spell-path.ts'
import { deathTicks, eraserRadius, stepMs, summonTicks, vanishTicks, type Brush, type Level, type MagicEffect, type Point, type Tool } from '../world.ts'
import { direction } from './troop.ts'

export type OpenCountry = {
  wizard?: import('../input/wand.ts').WizardPose
  origin: Point
  troops: readonly Pick<Stray, 'x' | 'y' | 'born' | 'id' | 'rest' | 'erased' | 'blastAngle' | 'slot' | 'facing' | 'phase' | 'bar'>[]
}

type Measurement = ReturnType<typeof import('../brush-metrics.ts').measureBrush>
type Placement = Point & { slot: UnitSlot, radius: number, reservation?: number, done?: () => void }

type Stray = Point & {
  bar?: { until: number, fraction: number }
  slot: UnitSlot, radius: number, colossus: boolean, born: number, erased?: number, blastAngle?: number, damage: number, first: number
  id: number, activity?: Activity, rest?: Rest, home: Point, neighbors: Set<Stray>, room: boolean, facing: number, phase: number
}

const largest = Math.max(...Object.values(unitCatalogs).flatMap(catalog => catalog.order.map(spec => spec.body.radius)))
const side = 2 * (idleRadius + largest + 1)

// Index fixed homes in world coordinates. Wandering and knockback stay inside the same clear circle.
export function createStrays(report: (error: Error) => void, blocked: (point: Point) => boolean, send: (cmd: GameCommand) => void,
  summoned: (id: UnitContentId) => void, grid: WorldGrid) {
  let world: Kingdom | undefined
  let abilities: Level['abilities']
  let wizard: Point | undefined
  let presence: Presence | undefined
  let playing = true
  let detailed = true
  let areaRevision = 0, fading = 0
  let starter: UnitSlot | undefined
  let upgrades: Level['upgrades']
  let bonuses: Level['bonuses']
  let health = new Map<UnitSlot, number>()
  let tool: Tool | undefined
  let measurement: Measurement | undefined
  const troops: Stray[] = []
  const cells = new Map<number, Set<Stray>>()
  let walls: MagicEffect[] = []
  const idleAngles: number[] = []
  let nextId = 0, lastWalk = 0, tick = 0
  let nextRequest = 0
  let shoreRevision = 0
  const placements = new Set<Placement>()
  let pending: (() => void)[] = []
  function release(placement: Placement) {
    if (placements.delete(placement)) placement.done?.()
  }
  function finish(placement: Placement, placed?: number, ticks?: number) {
    release(placement)
    const { slot, reservation } = placement
    if (reservation !== undefined) send({ type: 'finish-summon', slot, request: reservation, placed, ticks })
  }
  function restricted(slot: UnitSlot) {
    const spec = armyUnitFor(slot)
    return !!(spec.summonLimits || spec.spawnCooldownTicks)
  }
  function dismiss(troop: Stray, time: number, cause?: 'death') {
    if (troop.erased !== undefined) return
    troop.erased = time
    fading++
    areaRevision++
    if (restricted(troop.slot)) send({ type: 'leave-country', id: troop.id, cause })
  }
  function inRange(point: Point) {
    return !wizard || inWizardRange(wizard, point, abilities) || presence?.covers(point.x, point.y)
  }
  function setWizard(point: Point) {
    const previous = wizard
    wizard = point
    // Outside the old circle, only a change to kingdom coverage can free a slot.
    const reach = magicRange(abilities) + idleRadius
    const refresh = previous && presence?.active && troops.length > (2 * reach / side + 2) ** 2
      ? nearbyHomes(previous, reach) : troops
    refreshCoverage(refresh)
  }
  function refreshCoverage(affected: Iterable<Stray>) {
    for (const request of placements) if (!inRange(request)) finish(request)
    const now = performance.now()
    let dismissed = false
    for (const troop of affected) {
      if (troop.erased !== undefined || inRange(troop)) continue
      dismiss(troop, now)
      dismissed = true
    }
    if (!playing && dismissed) removeErased(now, now)
  }
  function reserve(placement: Placement, draw: Measurement | undefined) {
    return new Promise<boolean>(resolve => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = ({ data }) => {
        port1.close()
        if (draw && placements.has(placement) && typeof data === 'object') {
          if (data.cap) draw.result.cap = true
          if (data.cooldown) draw.result.cooldown = true
        }
        resolve(data === true)
      }
      placement.reservation = ++nextRequest
      send({ type: 'summon', slot: placement.slot, request: placement.reservation, reply: port2, detail: !!draw })
    })
  }
  function maxHp(slot: UnitSlot) {
    let hp = health.get(slot)
    if (hp === undefined) {
      hp = trainUnit(armyUnitFor(slot), upgrades, bonuses).body.maxHp
      health.set(slot, hp)
    }
    return hp
  }

  function key(home: Point) {
    return Math.floor(home.x / side) * 65536 + Math.floor(home.y / side)
  }

  function* nearbyHomes(point: Point, reach: number) {
    const right = Math.floor((point.x + reach) / side), bottom = Math.floor((point.y + reach) / side)
    const top = Math.floor((point.y - reach) / side)
    for (let x = Math.floor((point.x - reach) / side); x <= right; x++) for (let y = top; y <= bottom; y++) {
      const cell = cells.get(x * 65536 + y)
      if (cell) yield* cell
    }
  }

  // One fixed home cell covers every position its troops can wander to.
  function* areas() {
    for (const cell of cells.values()) for (const { home, erased } of cell) {
      if (erased !== undefined) continue
      const x = (Math.floor(home.x / side) + .5) * side
      const y = (Math.floor(home.y / side) + .5) * side
      yield { point: { x, y }, margin: side / 2 + idleRadius }
      break
    }
  }

  function place(point: Point, home: Point, slot: UnitSlot, spec: UnitDefinition, room: boolean, born: number, damage: number): Stray {
    const id = ++nextId
    const troop: Stray = { ...point, born, radius: spec.body.radius, slot, id, damage, colossus: spec.art === 'legendary',
      first: firstIdleTick(id, tick), home: { ...home }, neighbors: new Set(),
      room, facing: 3, phase: -1 }
    attach(troop)
    troops.push(troop)
    return troop
  }

  function attach(troop: Stray) {
    const { home } = troop
    for (const other of nearbyHomes(home, side)) link(troop, other)
    const index = key(home)
    const cell = cells.get(index)
    if (cell) cell.add(troop)
    else cells.set(index, new Set([troop]))
    areaRevision++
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
      // Keep the six-number format. Old saves and evacuated troops have zero wounds.
      data[i++] = troop.damage * 2 + Number(troop.room)
    }
    return data
  }

  function restore(data: Float64Array) {
    if (troops.length || data.length % 6) throw new Error('Invalid open-country formation.')
    resettle(data)
  }

  function resettle(data: Float64Array) {
    if (!data.length) return
    const returning: Pick<IdleTroop, 'id' | 'slot'>[] = []
    const born = performance.now() - summonTicks * stepMs
    for (let i = 0; i < data.length; i += 6) {
      const slot = data[i + 2] as UnitSlot
      const home = { x: data[i + 3], y: data[i + 4] }
      const point = { x: data[i], y: data[i + 1] }
      if (!inRange(point)) continue
      const flags = data[i + 5]
      const damage = flags > 1 ? Math.min(Math.floor(flags / 2), maxHp(slot) - 1) : 0
      const troop = place(point, home, slot, armyUnitFor(slot), !!(flags & 1), born, damage)
      if (restricted(slot)) returning.push({ id: troop.id, slot })
    }
    if (returning.length) send({ type: 'restore-country', troops: returning })
  }

  function setMagic(effects: readonly MagicEffect[] | undefined) {
    if (!walls.length && !effects?.length) return
    const previous = walls
    walls = effects?.filter(effect => effect.kind === 'iceWall') ?? []
    for (const wall of walls) {
      if (!previous.some(other => sameWall(other, wall))) raiseIce(wall)
    }
  }

  function sameWall(a: MagicEffect, b: MagicEffect) {
    return a.tick === b.tick && a.x === b.x && a.y === b.y
  }

  function overlaps(point: Point, radius: number, other: Point & { radius: number }) {
    return (point.x - other.x) ** 2 + (point.y - other.y) ** 2 < (radius + other.radius) ** 2
  }

  function clearLanding(troop: Stray, point: Point) {
    for (const other of nearbyHomes(point, troop.radius + largest + idleRadius)) {
      if (other !== troop && !other.colossus && other.erased === undefined && overlaps(point, troop.radius, other)) return false
    }
    return true
  }

  // Ice can displace a troop beyond its indexed, terrain-checked idle circle.
  async function displace(kingdom: Kingdom, wall: MagicEffect, troop: Stray, reserved: (Point & { radius: number })[]) {
    const revision = shoreRevision, { radius } = troop
    let blockedBank: Point | undefined
    for (let bank = 0; bank < 2; bank++) {
      const point = pushFromIce(wall, troop, radius, p => {
        if (blockedBank && (p.x - troop.x) * (blockedBank.x - troop.x) + (p.y - troop.y) * (blockedBank.y - troop.y) >= 0) return false
        return !reserved.some(q => overlaps(p, radius, q)) && !walls.some(other => other !== wall && iceBlocks(other, p, radius))
          && clearLanding(troop, p)
      })
      if (!point) return
      reserved.push({ ...point, radius })
      const room = await kingdom.openGround(point, radius + idleRadius + 1)
      if (!room && !await kingdom.openGround(point, radius)) {
        blockedBank = point
        continue
      }
      if (revision !== shoreRevision || troop.erased !== undefined || !cells.get(key(troop.home))?.has(troop)
        || !walls.some(other => sameWall(other, wall)) || !iceBlocks(wall, troop, radius)
        || blockedByIce(point, radius) || !clearLanding(troop, point)) return
      detach(troop)
      troop.neighbors.clear()
      troop.home = point
      troop.x = point.x
      troop.y = point.y
      troop.room = room
      troop.activity = troop.rest = undefined
      troop.phase = -1
      attach(troop)
      if (!inRange(troop)) dismiss(troop, performance.now())
      return
    }
  }

  function raiseIce(wall: MagicEffect) {
    if (!cells.size || !world) return
    const { left, right, top, bottom } = measurePath(wall.path ?? [wall, wall.end!])
    const reach = Math.max(right - left, bottom - top) / 2 + wall.radius + largest + idleRadius
    const center = { x: (left + right) / 2, y: (top + bottom) / 2 }
    const candidates = troops.length > (2 * reach / side + 2) ** 2 ? nearbyHomes(center, reach) : troops
    const reserved: (Point & { radius: number })[] = []
    for (const troop of candidates) {
      if (!troop.colossus && troop.erased === undefined && iceBlocks(wall, troop, troop.radius)) {
        void displace(world, wall, troop, reserved).catch(report)
      }
    }
  }

  function blockedByIce(point: Point, radius: number) {
    for (const wall of walls) if (iceBlocks(wall, point, radius)) return true
    return false
  }

  const stroke = createStroke(point => {
    if (tool === undefined || tool === 'eraser') return
    const draw = measurement
    if (!inRange(point)) {
      if (draw) draw.result.range = true
      return
    }
    const slot = tool
    const spec = armyUnitFor(slot)
    const { contentId, body: { radius }, spawnCooldownTicks } = spec
    const request = { x: point.x, y: point.y, slot, radius, done: draw?.reserve() }
    placements.add(request)
    const probe = () => {
      if (!placements.has(request) || blocked(point) || blockedByIce(point, radius)) {
        return finish(request)
      }
      void world!.openGround(point, radius).then(async open => {
        if (!open || !placements.has(request)) return
        if (restricted(slot)) {
          for (const t of nearbyHomes(point, 2 * radius + idleRadius)) {
            if (t.erased === undefined && t.slot === slot && overlaps(point, radius, t)) return
          }
          if (!await reserve(request, draw) || !placements.has(request)) return
        }
        // A wall can rise while the terrain or summon reservation is pending.
        if (blockedByIce(point, radius)) return finish(request)
        const replaced: Stray[] = []
        for (const t of nearbyHomes(point, radius + largest + idleRadius)) {
          if (t.erased === undefined && overlaps(point, radius, t)) replaced.push(t)
        }
        if (point.automatic && replaced.length || replaced.some(t => t.slot === slot)) return finish(request)
        // Only a successful placement supersedes earlier samples, regardless of reply order.
        for (const earlier of placements) {
          if (earlier === request) break
          if (overlaps(point, radius, earlier)) finish(earlier)
        }
        const born = performance.now()
        for (const troop of replaced) dismiss(troop, born)
        const troop = place(point, point, slot, spec, false, born, 0)
        if (draw) draw.result.summoned++
        finish(request, troop.id, spawnCooldownTicks)
        summoned(contentId)
        if (troop.colossus) return
        const revision = shoreRevision, home = troop.home
        void world!.openGround(point, radius + idleRadius + 1).then(room => {
          if (revision === shoreRevision && troop.home === home) troop.room = room
        }).catch(report)
      }).finally(() => release(request)).catch(report)
    }
    if (world) probe()
    else pending.push(probe)
  }, () => tool === undefined || tool === 'eraser' ? undefined : brushSpread(abilities, armyUnitFor(tool).body.radius))
  function cancelSpawns() {
    for (const request of placements) finish(request)
    pending = []
    stroke.stop()
  }

  let erasedByBrush = 0
  function erase(point: Point) {
    if (!inRange(point)) return
    for (const request of placements) {
      if (Math.hypot(point.x - request.x, point.y - request.y) <= eraserRadius) finish(request)
    }
    for (const troop of nearbyHomes(point, eraserRadius + idleRadius)) {
      if (troop.erased !== undefined || Math.hypot(point.x - troop.x, point.y - troop.y) > eraserRadius) continue
      dismiss(troop, performance.now())
      erasedByBrush++
    }
  }

  function blockedStep(troop: Stray, x: number, y: number) {
    if (troop.colossus) return grid.gridIndex(x, y) < 0
    if (walls.length && blockedByIce({ x, y }, troop.radius)) return true
    for (const other of troop.neighbors) {
      if (other.erased === undefined && (x - other.x) ** 2 + (y - other.y) ** 2 < (troop.radius + other.radius) ** 2) return true
    }
    return false
  }

  function showHealth(troop: Stray, tick: number) {
    troop.bar = { until: tick + healthBarTicks, fraction: 1 - troop.damage / maxHp(troop.slot) }
  }

  function heal(center: Point & { tick: number }, radius: number, amount: number) {
    if (!cells.size || !amount) return
    for (const troop of nearbyHomes(center, radius + largest + idleRadius)) {
      if (!troop.damage || troop.erased !== undefined) continue
      if ((troop.x - center.x) ** 2 + (troop.y - center.y) ** 2 <= (radius + troop.radius) ** 2) {
        troop.damage = Math.max(0, troop.damage - amount)
        showHealth(troop, center.tick)
      }
    }
  }

  function fireball(center: Point & { tick: number }, radius: number, damage: number, knockback: number): Counts {
    const losses: Counts = new Map()
    if (!cells.size) return losses
    const now = performance.now()
    const survivors: { troop: Stray, distance: number }[] = []
    for (const troop of nearbyHomes(center, radius + largest + idleRadius)) {
      if (troop.erased !== undefined) continue
      const dx = troop.x - center.x, dy = troop.y - center.y
      const distance = dx * dx + dy * dy
      if (distance > (radius + troop.radius) ** 2) continue
      if (troop.colossus && armyUnitFor(troop.slot).movement.kind === 'flight') continue
      troop.damage += damage
      if (troop.damage >= maxHp(troop.slot)) {
        if (knockback) troop.blastAngle = Math.atan2(dy, dx)
        dismiss(troop, now, 'death')
        addCount(losses, 'fallen:' + armyUnitFor(troop.slot).contentId, 1)
      } else {
        if (damage) showHealth(troop, center.tick)
        if (knockback && (troop.room || troop.colossus)) survivors.push({ troop, distance })
      }
    }
    // Let the outer ranks move first. Stay inside the indexed idle circle.
    survivors.sort((a, b) => b.distance - a.distance)
    for (const { troop } of survivors) {
      const { x, y, home } = troop
      const angle = Math.atan2(y - center.y, x - center.x)
      const dx = Math.cos(angle), dy = Math.sin(angle), step = Math.min(troop.radius, 5)
      for (let d = 0; d < knockback;) {
        d = Math.min(d + step, knockback)
        const nx = x + d * dx, ny = y + d * dy
        if ((nx - home.x) ** 2 + (ny - home.y) ** 2 > idleRadius ** 2 || blockedStep(troop, nx, ny)) break
        troop.x = nx
        troop.y = ny
      }
      troop.activity = troop.rest = undefined
      troop.phase = -1
      if (!inRange(troop)) dismiss(troop, now)
    }
    return losses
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
      if (blockedStep(troop, x, y)) {
        activity.walk = undefined
        continue
      }
      troop.facing = direction(Math.atan2(y - troop.y, x - troop.x))
      troop.x = x
      troop.y = y
      troop.phase = advanceRun(phase, step.length, armyUnitFor(troop.slot).runPhasePerUnit)
      if (!inRange(troop)) dismiss(troop, time)
    }
  }

  function detach(troop: Stray) {
    if (troop.erased === undefined) areaRevision++
    else fading--
    const index = key(troop.home)
    const cell = cells.get(index)!
    cell.delete(troop)
    if (!cell.size) cells.delete(index)
    for (const other of troop.neighbors) other.neighbors.delete(troop)
  }

  let joining = false
  function regroup(near: (center: Point, margin: number) => boolean) {
    if (joining || !playing || !troops.length) return
    const nearby = new Map<number, boolean>()
    const candidates: IdleTroop[] = []
    for (const { id, slot, x, y, erased, damage, bar } of troops) {
      if (erased !== undefined) continue
      const cell = grid.gridIndex(x, y)
      if (!nearby.has(cell)) nearby.set(cell, near(grid.gridPoint(cell), worldStep / 2))
      if (!nearby.get(cell)) continue
      candidates.push(bar || damage ? { id, slot, x, y, damage, hurtUntil: bar?.until } : { id, slot, x, y })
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

  function removeErased(through: number, blastThrough: number) {
    let kept = 0
    for (const troop of troops) {
      if (troop.erased !== undefined && troop.erased <= (troop.blastAngle === undefined ? through : blastThrough)) detach(troop)
      else troops[kept++] = troop
    }
    troops.length = kept
  }

  function advance(time: number, paused: boolean) {
    if (!playing || !troops.length) return
    if (detailed && !paused) wander(time)
    if (fading) removeErased(time - vanishTicks * stepMs, time - deathTicks * stepMs)
  }

  return {
    resettle, fireball, heal, setMagic, blockedByIce,
    areas,
    occupies(site: Point, { radius, contains }: GuardianParcel) {
      const reach = radius + idleRadius
      const candidates = troops.length > (2 * reach / side + 2) ** 2 ? nearbyHomes(site, reach) : troops
      for (const { x, y, erased } of candidates) {
        if (erased === undefined && Math.abs(x - site.x) <= radius && Math.abs(y - site.y) <= radius && contains(x, y)) return true
      }
      return false
    },
    get areaRevision() { return areaRevision },
    setDetailed(value: boolean) {
      if (detailed === value) return
      detailed = value
      if (!value) cancelSpawns()
    },
    nearTown(site: Point, { width, height }: Pick<Level, 'width' | 'height'>): IdleTroop[] {
      cancelSpawns()
      shoreRevision++
      const nearby: IdleTroop[] = []
      for (const troop of nearbyHomes(site, Math.max(width, height) / 2 + idleRadius + largest)) {
        const { erased, home, radius, id, slot, x, y, damage } = troop
        if (erased !== undefined || Math.abs(home.x - site.x) > width / 2 + idleRadius + radius ||
            Math.abs(home.y - site.y) > height / 2 + idleRadius + radius) continue
        nearby.push({ id, slot, x, y, damage, hurtUntil: troop.bar?.until })
      }
      return nearby
    },
    catastrophe(impacts: readonly Scar[]) {
      const impact = impacts[0]
      cancelSpawns()
      if (impact.spell === 'moonfall') shoreRevision++
      const losses = new Map<UnitSlot, number>()
      const now = performance.now()
      for (const troop of troops) {
        if (troop.erased !== undefined) continue
        if (!hitByAny(impacts, troop.x, troop.y)) {
          if (troop.room && impact.spell === 'moonfall' &&
            (troop.home.x - impact.x) ** 2 + (troop.home.y - impact.y) ** 2 <=
            (impact.radius + idleRadius + troop.radius + 1) ** 2) troop.room = false
          continue
        }
        dismiss(troop, now, 'death')
        losses.set(troop.slot, (losses.get(troop.slot) ?? 0) + 1)
      }
      removeErased(now, now)
      return losses
    },
    connect(kingdom: Kingdom) {
      world = kingdom
      for (const wall of walls) raiseIce(wall)
      for (const probe of pending) probe()
      pending = []
    },
    get abilities() { return abilities },
    get range() { return magicRange(abilities) },
    get presence() { return presence },
    setPresence(next: Presence) {
      presence = next
      if (wizard) refreshCoverage(troops)
    },
    equip(next: UnitSlot, learned?: Level['abilities'], ranks?: Level['upgrades'], strength?: Level['bonuses']) {
      abilities = learned
      if (starter === next && ranks === upgrades && strength === bonuses) return
      const previous = starter, priorHealth = health
      starter = next
      upgrades = ranks
      bonuses = strength
      health = new Map()
      if (previous !== next) for (const request of placements) finish(request)
      for (const troop of troops) {
        const slot = troop.slot
        if (previous !== next) {
          troop.slot = swapArmySlot(slot)
          troop.radius = armyUnitFor(troop.slot).body.radius
        }
        if (troop.damage && troop.erased === undefined) {
          troop.damage = Math.floor(troop.damage * maxHp(troop.slot) / priorHealth.get(slot)!)
          if (troop.bar) troop.bar.fraction = 1 - troop.damage / maxHp(troop.slot)
        }
      }
    },
    move(active: boolean) {
      if (playing && !active) {
        cancelSpawns()
        const now = performance.now()
        removeErased(now, now)
      }
      playing = active
    },
    get troops(): readonly Stray[] { return troops },
    recallAll() {
      cancelSpawns()
      const now = performance.now()
      for (const troop of troops) dismiss(troop, now)
    },
    sample(point: Brush, selected: Tool | undefined, draw?: Measurement) {
      measurement = draw
      erasedByBrush = 0
      tool = selected
      stroke.setEraser(tool === 'eraser' ? erase : undefined)
      stroke.sample(point)
      return erasedByBrush
    },
    stop: stroke.stop, advance, regroup, joined, setWizard, save, restore,
  }
}
