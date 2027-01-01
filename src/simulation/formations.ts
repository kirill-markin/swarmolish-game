import { combatRole, role } from './tactics.ts'
import type { BattleUnit } from '../content/creatures.ts'
import type { UnitSlot } from '../content/units.ts'
import { stride } from '../world-core.ts'
import type { Point } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import type { createGrid } from './grid.ts'
import type { createDefenseRoutes } from './siege.ts'
import { isClearing } from './worker-protocol.ts'

type Pattern = { min: number, max: number, files: number, spacing: number, release: number }
const patterns: Partial<Record<number, Pattern>> = {
  [role.peasant]: { min: 4, max: 6, files: 3, spacing: 6, release: 40 },
  [role.shieldbearer]: { min: 4, max: 10, files: 5, spacing: 2.5, release: 48 },
  [role.archer]: { min: 3, max: 8, files: 8, spacing: 3, release: 24 },
  [role.knight]: { min: 2, max: 4, files: 4, spacing: 4, release: 72 },
}
type Squad = {
  members: number[], target: number, spec: BattleUnit, pattern: Pattern
  x: number, y: number, ux: number, uy: number, width: number, widenAt: number, blocked: number
}
type Routes = ReturnType<typeof createDefenseRoutes>

export function createFormations(level: BattleInput, grid: ReturnType<typeof createGrid>,
  point: (target: number) => Point | undefined, sizeOf: (target: number) => number) {
  let roster = level.unitSpecs.player
  if (!level.playerRace || isClearing(level) || !Object.values(roster).some(spec => spec && patterns[combatRole(spec)])) return

  const squads = new Set<Squad>()
  const owner: (Squad | undefined)[] = []
  const candidates: number[] = []
  let retry = new Int32Array(0)
  let offsets = new Float32Array(0)
  let updated = 0

  function equip(next: BattleInput) {
    roster = next.unitSpecs.player
    for (const group of squads) group.spec = roster[group.spec.id]!
  }

  function reserve(length: number) {
    if (length <= retry.length) return
    const previous = retry, slots = offsets
    retry = new Int32Array(length)
    retry.set(previous)
    offsets = new Float32Array(length * 2)
    offsets.set(slots)
  }

  function compact(index: number, last: number) {
    const group = owner[index]
    if (group) {
      group.members.splice(group.members.indexOf(index), 1)
      if (!group.members.length) squads.delete(group)
      group.width = 0
    }
    const moved = owner[last]
    if (index !== last && moved) moved.members[moved.members.indexOf(last)] = index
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

  function gather(units: Float32Array, targets: Int32Array, k: number, tick: number) {
    const i = k * stride, target = targets[k]
    if (target < 0 || owner[k] || retry[k] > tick || units[i + 4] !== -1 || units[i + 3] < 0) return
    const spec = roster[units[i + 5] as UnitSlot]!
    const pattern = patterns[combatRole(spec)]
    if (!pattern) return
    const goal = point(target)
    const x = units[i], y = units[i + 1]
    if (!goal || (goal.x - x) ** 2 + (goal.y - y) ** 2 < (sizeOf(target) + spec.powers[0].trigger + pattern.release + 36) ** 2) return
    candidates.length = 0
    const reach = spec.combatRole === role.peasant ? 32 : 48
    for (const j of grid.within(units, x, y, reach)) {
      const other = j / stride
      if (units[j + 5] !== spec.id || targets[other] !== target || units[j + 4] !== -1 || units[j + 3] < 0 || retry[other] > tick) continue
      const group = owner[other]
      if (!group) candidates.push(other)
      else if (group.target === target && group.members.length < pattern.max && (group.x - x) ** 2 + (group.y - y) ** 2 < 36 ** 2) {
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
      const distance = (j: number) => (units[j * stride] - x) ** 2 + (units[j * stride + 1] - y) ** 2
      candidates.sort((a, b) => distance(a) - distance(b))
    }
    const members = candidates.slice(0, pattern.max)
    const group = { members, target, spec, pattern, x, y, ux: 0, uy: 0, width: 0, widenAt: 0, blocked: 0 }
    squads.add(group)
    for (const member of members) owner[member] = group
  }

  // Sort front to back, then left to right within each rank. Keep slots between changes.
  function assign(group: Squad, units: Float32Array) {
    const { members, width, ux, uy } = group
    const forward = (k: number) => units[k * stride] * ux + units[k * stride + 1] * uy
    const lateral = (k: number) => units[k * stride + 1] * ux - units[k * stride] * uy
    members.sort((a, b) => forward(b) - forward(a))
    for (let first = 0; first < members.length; first += width) {
      const row = members.slice(first, first + width).sort((a, b) => lateral(a) - lateral(b))
      for (let j = 0; j < row.length; j++) members[first + j] = row[j]
    }
    place(group)
  }

  function place({ members, width, spec, pattern }: Squad) {
    const spacing = 2 * spec.body.radius + pattern.spacing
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

  function align(group: Squad, units: Float32Array, targets: Int32Array, tick: number, routes: Routes) {
    const { members, target, spec, pattern } = group
    let x = 0, y = 0, count = 0, blocked = 0
    for (const k of members) {
      const i = k * stride
      if (targets[k] !== target || units[i + 4] !== -1 || (units[i + 3] < 0 && tick + units[i + 3] >= 12)
        || (units[i] - group.x) ** 2 + (units[i + 1] - group.y) ** 2 > 68 ** 2) {
        owner[k] = undefined
        retry[k] = tick + 24
        group.width = 0
        continue
      }
      if (units[i + 3] < 0 && tick + units[i + 3] > 5) blocked++
      members[count++] = k
      x += units[i]
      y += units[i + 1]
    }
    members.length = count
    group.blocked = blocked >= count * .35 ? group.blocked + 1 : 0
    const goal = point(target)
    if (!goal || count < pattern.min || group.blocked >= 2) return disband(group, tick)
    x /= count
    y /= count
    const dx = goal.x - x, dy = goal.y - y, distance = Math.hypot(dx, dy)
    const radius = spec.body.radius
    const gap = distance - radius - sizeOf(target)
    if (gap <= spec.powers[0].trigger + pattern.release + 12) return disband(group, tick)
    const ux = dx / distance, uy = dy / distance
    const spacing = 2 * radius + pattern.spacing
    const look = Math.min(88, gap - 32)
    const ahead = { x: x + ux * look, y: y + uy * look }
    let width = Math.min(count, pattern.files)
    if (tick < group.widenAt || !routes.clear(x, y, ahead, radius + spacing * (width - 1) / 2)) {
      // Several columns competing for one entrance move better as individuals.
      if (grid.within(units, x, y, 42).length > 2 * pattern.max) return disband(group, tick)
      // Recenter a drifting column by up to one file before giving up the passage.
      const narrow = radius + spacing / 2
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
    group.x = x
    group.y = y
    group.ux = ux
    group.uy = uy
    if (group.width !== width) {
      group.width = width
      assign(group, units)
    }
  }

  function advance(units: Float32Array, targets: Int32Array, count: number, tick: number, routes: Routes) {
    if (tick % 4) return
    updated = tick
    if (count > retry.length) reserve(targets.length)
    // Only one soldier in three initiates a search this round. Any neighbor can join.
    for (let k = tick / 4 % 3; k < count; k += 3) gather(units, targets, k, tick)
    for (const group of squads) align(group, units, targets, tick, routes)
  }

  function steer(k: number, target: number, x: number, y: number, gap: number, tick: number) {
    const group = owner[k]
    if (!group || !group.width || group.target !== target || gap <= group.pattern.release + group.spec.powers[0].trigger) return
    const { ux, uy, spec } = group
    const forward = offsets[k * 2] + spec.body.speed * (tick - updated), side = offsets[k * 2 + 1]
    const dx = group.x + ux * forward - uy * side - x, dy = group.y + uy * forward + ux * side - y
    if (dx * dx + dy * dy > 55 ** 2) return
    const loose = spec.combatRole === role.peasant
    const lag = dx * ux + dy * uy
    const lead = Math.max(loose ? 18 : 9, 1 - lag)
    const speed = Math.max(.7, Math.min(1.18, 1 + lag * (loose ? .025 : .065)))
    return { x: x + dx + ux * lead, y: y + dy + uy * lead, speed }
  }

  // Save slot order, not derived offsets or the catalog. Only a short retry timer is per soldier.
  function save(count: number, tick: number) {
    const waiting = new Uint8Array(count)
    for (let k = 0; k < count; k++) if (retry[k] > tick) waiting[k] = retry[k] - tick
    if (!squads.size && !waiting.some(Boolean)) return
    const groups = Array.from(squads, ({ members, target, x, y, ux, uy, width, widenAt, blocked }) =>
      ({ members: members.slice(), target, x, y, ux, uy, width, widenAt, blocked }))
    return { waiting, groups }
  }

  function restore(saved: NonNullable<ReturnType<typeof save>>, units: Float32Array, count: number, tick: number) {
    if (!(saved.waiting instanceof Uint8Array) || saved.waiting.length !== count || !Array.isArray(saved.groups)) {
      throw new RangeError('Invalid saved formation data.')
    }
    reserve(count)
    updated = tick - tick % 4
    for (let k = 0; k < count; k++) retry[k] = tick + saved.waiting[k]
    for (const data of saved.groups) {
      const { members, width, target, x, y, ux, uy, widenAt, blocked } = data
      if (!Array.isArray(members) || !members.length) throw new RangeError('Missing saved squad members.')
      const spec = roster[units[members[0] * stride + 5] as UnitSlot]
      const pattern = spec && patterns[combatRole(spec)]
      if (!spec || !pattern || members.length > pattern.max
        || !Number.isInteger(width) || width < 0 || width > pattern.files || width > members.length
        || !Number.isSafeInteger(target) || target < 0 || !Number.isSafeInteger(widenAt) || !Number.isSafeInteger(blocked)
        || ![x, y, ux, uy].every(Number.isFinite) || Math.abs(Math.hypot(ux, uy) - 1) > .001) {
        throw new RangeError('Invalid saved squad.')
      }
      const group = { ...data, members: members.slice(), spec, pattern }
      for (const k of members) {
        if (!Number.isInteger(k) || k < 0 || k >= count || owner[k] || units[k * stride + 5] !== spec.id) {
          throw new RangeError('Invalid saved squad member.')
        }
        owner[k] = group
      }
      squads.add(group)
      if (width) place(group)
    }
  }

  return { advance, compact, steer, save, restore, equip }
}
