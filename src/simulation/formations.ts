import { combatRole, role } from './tactics.ts'
import type { BattleUnit } from '../content/creatures.ts'
import type { UnitSlot } from '../content/units.ts'
import { stride } from '../world-core.ts'
import type { Point } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import type { createGrid } from './grid.ts'
import type { createDefenseRoutes } from './siege.ts'
import { createSquadSpacing, firingBearing, firingSectors, looseSpacing, spreadSupport } from './squad-spacing.ts'

type Pattern = { min: number, max: number, files: number, spacing: number, release: number }
const formTicks = 24
const syncRadius = 8, looseRadius = 24
const lookAhead = 88
const columnGap = 2.5
const patterns: Partial<Record<number, Pattern>> = {
  [role.peasant]: { min: 4, max: 6, files: 3, spacing: 20, release: 28 },
  [role.shieldbearer]: { min: 4, max: 10, files: 5, spacing: 32, release: 10 },
  [role.archer]: { min: 3, max: 8, files: 4, spacing: 24, release: 0 },
  [role.knight]: { min: 2, max: 4, files: 4, spacing: 40, release: 72 },
}
export type Squad = {
  members: number[], target: number, spec: BattleUnit, pattern: Pattern
  x: number, y: number, ux: number, uy: number, width: number, widenAt: number, blocked: number
  beat: number, formUntil?: number, sector?: number
}
type Clear = ReturnType<typeof createDefenseRoutes>['clear']
type Route = {
  point: (target: number, x: number) => Point | undefined
  sizeOf: (target: number) => number
  clear: Clear
}
export type FormationArmy = {
  stride: number
  within: (x: number, y: number, reach: number) => readonly number[]
  spec: (k: number) => BattleUnit
  x: (k: number) => number
  y: (k: number) => number
  phase: (k: number) => number
  stoppedTicks: (k: number, tick: number) => number
  swing: (k: number) => number
  retreating: (k: number) => boolean
  target: (k: number) => number
  sameTarget: (a: number, b: number) => boolean
  validTarget: (target: number) => boolean
  buildingCount: number
}

export function usesRanks(spec: BattleUnit): boolean {
  const kind = combatRole(spec)
  return !!(patterns[kind] || looseSpacing[kind])
}

export function createFormations(level: BattleInput, grid: ReturnType<typeof createGrid>,
  army: { units: Float32Array, targets: Int32Array, movement: Int8Array }, route: Route) {
  let roster = level.unitSpecs.player
  if (!Object.values(roster).some(spec => spec && usesRanks(spec))) return
  const ranks = createRanks({
    stride, buildingCount: level.sites.length,
    within: (x, y, reach) => grid.within(army.units, x, y, reach),
    spec: k => roster[army.units[k * stride + 5] as UnitSlot]!,
    x: k => army.units[k * stride], y: k => army.units[k * stride + 1],
    phase: k => army.units[k * stride + 3], swing: k => army.units[k * stride + 4],
    stoppedTicks: (k, tick) => tick + army.units[k * stride + 3],
    retreating: k => army.movement[k] < 0, target: k => army.targets[k],
    sameTarget: (a, b) => a === b, validTarget: target => target >= 0,
  })
  return {
    ...ranks,
    equip(next: BattleInput) {
      roster = next.unitSpecs.player
      ranks.equip()
    },
    advance: (count: number, tick: number) => ranks.advance(count, tick, route),
    march: (data: Float32Array, tick: number) => ranks.march(tick, (k, phase) => { data[k * stride + 3] = phase }),
    spread: (k: number, aim: Point) => army.units[k * stride + 3] < 0 ? undefined : ranks.spread(k, aim, route.clear),
  }
}

export function createRanks(army: FormationArmy) {
  const { sameTarget } = army
  const squads = new Set<Squad>()
  const separate = createSquadSpacing()
  const reserved = new Map<number, number>()
  const owner: (Squad | undefined)[] = []
  const candidates: number[] = []
  let retry = new Int32Array(0)
  let offsets = new Float32Array(0)
  let updated = 0

  function equip() {
    for (const group of squads) group.spec = army.spec(group.members[0])
  }

  function reserve(length: number) {
    if (length <= retry.length) return
    const previous = retry, slots = offsets
    retry = new Int32Array(length)
    retry.set(previous)
    offsets = new Float32Array(length * 2)
    offsets.set(slots)
  }

  function remove(index: number) {
    const group = owner[index]
    if (group) {
      group.members.splice(group.members.indexOf(index), 1)
      if (!group.members.length) squads.delete(group)
      group.width = 0
    }
    owner[index] = undefined
    retry[index] = 0
  }

  function compact(index: number, last: number) {
    remove(index)
    if (index === last) return
    const moved = owner[last]
    if (moved) moved.members[moved.members.indexOf(last)] = index
    owner[index] = moved
    owner[last] = undefined
    retry[index] = retry[last]
    retry[last] = 0
    offsets[index * 2] = offsets[last * 2]
    offsets[index * 2 + 1] = offsets[last * 2 + 1]
  }

  function disband(group: Squad, tick: number) {
    squads.delete(group)
    for (const k of group.members) {
      owner[k] = undefined
      retry[k] = tick + 48
    }
  }

  function gather(k: number, tick: number, route: Route) {
    const target = army.target(k)
    if (!army.validTarget(target) || owner[k] || retry[k] > tick || army.swing(k) !== -1 || army.phase(k) < 0 || army.retreating(k)) return
    const spec = army.spec(k)
    const pattern = patterns[combatRole(spec)]
    if (!pattern) return
    const x = army.x(k), y = army.y(k)
    const goal = route.point(target, x)
    if (!goal || (goal.x - x) ** 2 + (goal.y - y) ** 2 < (route.sizeOf(target) + spec.powers[0].trigger + pattern.release + 36) ** 2) return
    candidates.length = 0
    const reach = spec.combatRole === role.peasant ? 32 : 48
    for (const j of army.within(x, y, reach)) {
      const other = j / army.stride
      const candidate = army.spec(other)
      if (candidate.id !== spec.id || candidate.race !== spec.race || !sameTarget(army.target(other), target)
        || army.swing(other) !== -1 || army.phase(other) < 0 || army.retreating(other) || retry[other] > tick) continue
      const group = owner[other]
      if (!group) candidates.push(other)
      else if (sameTarget(group.target, target) && group.members.length < pattern.max && (group.x - x) ** 2 + (group.y - y) ** 2 < 36 ** 2) {
        group.members.push(k)
        group.width = 0
        owner[k] = group
        return
      }
    }
    if (candidates.length < pattern.min) {
      retry[k] = tick + 24
      return
    }
    if (candidates.length > pattern.max) {
      const distance = (j: number) => (army.x(j) - x) ** 2 + (army.y(j) - y) ** 2
      candidates.sort((a, b) => distance(a) - distance(b))
    }
    const members = candidates.slice(0, pattern.max)
    const group = { members, target, spec, pattern, x, y, ux: 0, uy: 0, width: 0, widenAt: 0, blocked: 0, beat: (k * 5 + tick) % 12 }
    squads.add(group)
    for (const member of members) owner[member] = group
  }

  // Sort front to back, then left to right within each rank. Keep slots between changes.
  function assign(group: Squad) {
    const { members, width, ux, uy } = group
    const forward = (k: number) => army.x(k) * ux + army.y(k) * uy
    const lateral = (k: number) => army.y(k) * ux - army.x(k) * uy
    members.sort((a, b) => forward(b) - forward(a))
    for (let first = 0; first < members.length; first += width) {
      const row = members.slice(first, first + width).sort((a, b) => lateral(a) - lateral(b))
      for (let j = 0; j < row.length; j++) members[first + j] = row[j]
    }
    place(group)
  }

  function place({ members, width, spec, pattern }: Squad) {
    const spacing = width === 2 && members.length > 2 ? 2 * spec.body.radius + columnGap : pattern.spacing
    const rows = Math.ceil(members.length / width)
    for (let first = 0; first < members.length; first += width) {
      const length = Math.min(width, members.length - first)
      for (let j = 0; j < length; j++) {
        const k = members[first + j]
        const stagger = spec.combatRole === role.peasant ? (j % 2 ? 2 : -2) : 0
        offsets[2 * k] = ((rows - 1) / 2 - first / width) * spacing + stagger
        offsets[2 * k + 1] = (j - (length - 1) / 2) * spacing
      }
    }
  }

  function align(group: Squad, tick: number, routes: Route) {
    const { members, target, spec, pattern } = group
    const attack = spec.powers[0]
    const bow = attack.shape === 'arrow'
    const { spacing } = pattern
    const halfSpan = spacing * (pattern.files - 1) / 2
    const leash = Math.max(68, halfSpan + 20)
    let x = 0, y = 0, count = 0, blocked = 0
    for (const k of members) {
      const swing = army.swing(k), stalled = army.phase(k) < 0 ? army.stoppedTicks(k, tick) : 0
      if (!sameTarget(army.target(k), target) || army.retreating(k) || swing < -1 || (!bow && swing >= 0) || stalled >= 12
        || (army.x(k) - group.x) ** 2 + (army.y(k) - group.y) ** 2 > leash ** 2) {
        owner[k] = undefined
        retry[k] = tick + 24
        group.width = 0
        continue
      }
      if (stalled > 5) blocked++
      members[count++] = k
      x += army.x(k)
      y += army.y(k)
    }
    members.length = count
    group.blocked = blocked >= count * .35 ? group.blocked + 1 : 0
    const goal = routes.point(target, group.x)
    if (!goal || count < pattern.min || group.blocked >= 2) return disband(group, tick)
    x /= count
    y /= count
    const dx = goal.x - x, dy = goal.y - y, distance = Math.hypot(dx, dy)
    const radius = spec.body.radius
    const gap = distance - radius - routes.sizeOf(target)
    if (gap <= (bow ? attack.resumeRange : attack.trigger + pattern.release + 12)) return disband(group, tick)
    let ux = dx / distance, uy = dy / distance
    // Keep the destination itself outside the swept footprint of the front rank.
    let width = Math.min(count, pattern.files)
    const clearance = Math.min(gap - 1, spacing * (width - 1) / 2)
    const look = Math.min(lookAhead, gap - clearance - 1)
    const ahead = { x: x + ux * look, y: y + uy * look }
    const atGate = 'gate' in goal && goal.gate && gap <= lookAhead
    if (atGate || tick < group.widenAt || !routes.clear(x, y, ahead, radius + clearance)) {
      // Several columns competing for one entrance move better as individuals.
      if (count === 2 || army.within(x, y, 42).length > 2 * pattern.max) return disband(group, tick)
      // Recenter a drifting column by up to one file before giving up the passage.
      const narrow = 2 * radius + columnGap / 2
      if (!routes.clear(x, y, ahead, narrow)) {
        let shift = 0
        for (const side of [-3, 3, -6, 6, -9, 9]) {
          if (!routes.clear(x - uy * side, y + ux * side, { x: ahead.x - uy * side, y: ahead.y + ux * side }, narrow)) continue
          shift = side
          break
        }
        if (!shift) return disband(group, tick)
        x -= uy * shift
        y += ux * shift
      }
      width = 2
      if (tick >= group.widenAt) group.widenAt = tick + 16
    }
    // Fan out on approach, then hold a fixed heading when close to the reserved line.
    const forming = bow && gap <= attack.trigger + 20
    if (bow && width > 2 && target >= 0 && target < army.buildingCount && gap < attack.trigger + 160) {
      const bearing = firingBearing(reserved, group, ux, uy)
      if (bearing) {
        const side = bearing.x * uy - bearing.y * ux
        if (!forming) {
          const slide = Math.max(-24, Math.min(24, side * (radius + routes.sizeOf(target) + attack.trigger - 10)))
          const slow = Math.abs(slide) * .36
          x -= uy * slide + ux * slow
          y += ux * slide - uy * slow
        } else if (Math.abs(side) <= .2 && bearing.x * ux + bearing.y * uy > 0) {
          ux = bearing.x
          uy = bearing.y
        }
      }
    } else group.sector = undefined
    if (forming) {
      if (width === 2) return disband(group, tick)
      // Leave room for the rear rank and its outer files inside the actual bow range.
      group.formUntil ??= tick + formTicks
      const depth = count > width ? spacing / 2 : 0
      const range = radius + routes.sizeOf(target) + attack.trigger
      const reach = Math.sqrt(range ** 2 - clearance ** 2) - depth - 2
      x = goal.x - ux * reach
      y = goal.y - uy * reach
    } else group.formUntil = undefined
    group.x = x
    group.y = y
    group.ux = ux
    group.uy = uy
    if (group.width !== width) {
      group.width = width
      assign(group)
    }
  }

  function advance(count: number, tick: number, routes: Route) {
    if (tick % 4) return
    updated = tick
    if (count > retry.length) reserve(Math.max(count, retry.length * 2))
    // Only one soldier in three initiates a search this round. Any neighbor can join.
    for (let k = tick / 4 % 3; k < count; k += 3) gather(k, tick, routes)
    reserved.clear()
    for (const { sector, target } of squads) {
      if (sector !== undefined) reserved.set(target, (reserved.get(target) ?? 0) | (1 << sector))
    }
    for (const group of squads) align(group, tick, routes)
    if (squads.size > 1) separate(squads)
  }

  function steer(k: number, target: number, x: number, y: number, gap: number, tick: number) {
    const group = owner[k]
    if (!group || !group.width || !sameTarget(group.target, target)) return
    const { ux, uy, spec } = group
    const firing = group.formUntil !== undefined
    const range = spec.powers[0].trigger
    if (gap <= range + group.pattern.release && (group.formUntil === undefined || tick >= group.formUntil)) return
    const forward = offsets[k * 2] + (firing ? 0 : spec.body.speed * (tick - updated)), side = offsets[k * 2 + 1]
    const dx = group.x + ux * forward - uy * side - x, dy = group.y + uy * forward + ux * side - y
    const reach = Math.max(55, group.pattern.spacing * (group.width - 1) / 2 + 14)
    if (dx * dx + dy * dy > reach ** 2) return
    if (firing) {
      if (gap <= range && (dx * dx + dy * dy <= 2 ** 2 || dx * ux + dy * uy < -2)) return
      return { x: x + dx, y: y + dy, speed: 1 }
    }
    const loose = spec.combatRole === role.peasant
    const lag = dx * ux + dy * uy
    const lead = Math.max(loose ? 18 : 9, 1 - lag)
    const speed = Math.max(.7, Math.min(1.18, 1 + lag * (loose ? .025 : .065)))
    return { x: x + dx + ux * lead, y: y + dy + uy * lead, speed }
  }

  // Only the displayed stride is shared. Keep each soldier's actual travel,
  // stop timer and attack clock intact, including while catching up.
  function march(tick: number, display: (k: number, phase: number) => void) {
    for (const group of squads) {
      const { members, target, spec, width, ux, uy, beat } = group
      if (!width || spec.combatRole === role.knight) continue
      const phase = (tick * Math.min(1, spec.runPhasePerUnit * spec.body.speed) + beat) % 12
      const advance = group.formUntil === undefined ? spec.body.speed * (tick - updated + 1) : 0
      for (const k of members) {
        const current = army.phase(k)
        if (!sameTarget(army.target(k), target) || army.retreating(k) || army.swing(k) !== -1 || current < 0) continue
        const dx = army.x(k) - group.x, dy = army.y(k) - group.y
        const lag = dx * ux + dy * uy - offsets[k * 2] - advance
        const side = dy * ux - dx * uy - offsets[k * 2 + 1]
        const error = lag * lag + side * side
        if (error >= looseRadius ** 2) continue
        const drift = spec.combatRole === role.peasant ? k % 5 - 2 : 0
        const delta = (phase + drift - current + 18) % 12 - 6
        const weight = Math.min(1, (looseRadius ** 2 - error) / (looseRadius ** 2 - syncRadius ** 2))
        display(k, Math.fround(current + delta * weight + 12) % 12)
      }
    }
  }

  // Save slot order, not derived offsets or the catalog. Only a short retry timer is per soldier.
  function save(count: number, tick: number) {
    const waiting = new Uint8Array(count)
    for (let k = 0; k < count; k++) if (retry[k] > tick) waiting[k] = retry[k] - tick
    if (!squads.size && !waiting.some(Boolean)) return
    const groups = Array.from(squads, ({ members, target, x, y, ux, uy, width, widenAt, blocked, beat, formUntil, sector }) =>
      ({ members: members.slice(), target, x, y, ux, uy, width, widenAt, blocked, beat, formUntil, sector }))
    return { waiting, groups }
  }

  function restore(saved: NonNullable<ReturnType<typeof save>>, count: number, tick: number) {
    if (!(saved.waiting instanceof Uint8Array) || saved.waiting.length !== count || !Array.isArray(saved.groups)) {
      throw new RangeError('Invalid saved formation data.')
    }
    reserve(count)
    updated = tick - tick % 4
    for (let k = 0; k < count; k++) retry[k] = tick + saved.waiting[k]
    for (const data of saved.groups) {
      const { members, width, target, x, y, ux, uy, widenAt, blocked } = data
      if (!Array.isArray(members) || !members.length) throw new RangeError('Missing saved squad members.')
      const spec = army.spec(members[0])
      const pattern = spec && patterns[combatRole(spec)]
      // Older checkpoints can have a single line of up to eight archers.
      const legacyLine = spec?.combatRole === role.archer && width > 4 && data.beat === undefined
      if (!spec || !pattern || members.length > pattern.max
        || !Number.isInteger(width) || width < 0 || (!legacyLine && width > pattern.files) || width > members.length
        || (data.beat !== undefined && (!Number.isInteger(data.beat) || data.beat < 0 || data.beat >= 12))
        || (data.sector !== undefined && (spec.combatRole !== role.archer || !Number.isInteger(data.sector) || data.sector < 0 || data.sector >= firingSectors))
        || (data.formUntil !== undefined && (spec.combatRole !== role.archer || !Number.isSafeInteger(data.formUntil) || data.formUntil < 0 || data.formUntil > tick + formTicks))
        || !Number.isSafeInteger(target) || !army.validTarget(target) || !Number.isSafeInteger(widenAt) || !Number.isSafeInteger(blocked)
        || ![x, y, ux, uy].every(Number.isFinite) || Math.abs(Math.hypot(ux, uy) - 1) > .001) {
        throw new RangeError('Invalid saved squad.')
      }
      const group = { ...data, width: legacyLine ? 0 : width, beat: data.beat ?? 0, members: members.slice(), spec, pattern }
      for (const k of members) {
        if (!Number.isInteger(k) || k < 0 || k >= count || owner[k] || army.spec(k).id !== spec.id || army.spec(k).race !== spec.race) {
          throw new RangeError('Invalid saved squad member.')
        }
        owner[k] = group
      }
      squads.add(group)
      if (group.width) place(group)
    }
  }

  return { advance, compact, remove, steer, march, save, restore, equip, spread: spreadSupport(army) }
}
