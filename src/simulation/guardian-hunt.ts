import { indexLand } from '../town-presence.ts'
import { stepMs, stride } from '../world-core.ts'
import type { GuardSnapshot, Point } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import type { District } from './civilians.ts'

export type Hunt = Readonly<{ retaliateUntil: number, focusedUntil: number, returning?: true }>
type Guardian = GuardSnapshot & { guardianHunt?: Hunt }

export const focusTicks = Math.round(20_000 / stepMs)

export function guardianHunt(edges: Int32Array, guards: Guardian[], level: BattleInput) {
  const territory = indexLand(edges)
  const guardians = guards.filter((_, i) => level.unitSpecs.settlement[i].art === 'legendary')
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (let i = 0; i < edges.length; i += 2) {
    left = Math.min(left, edges[i])
    right = Math.max(right, edges[i])
    top = Math.min(top, edges[i + 1])
    bottom = Math.max(bottom, edges[i + 1])
  }

  function occupied(x: number, y: number, army: District['military']) {
    if (!army.count || x + army.bounds.width / 2 < left || x - army.bounds.width / 2 > right
      || y + army.bounds.height / 2 < top || y - army.bounds.height / 2 > bottom) return false
    for (let i = 0; i < army.count * stride; i += stride) {
      const px = x + army.units[i], py = y + army.units[i + 1]
      if (px >= left && px <= right && py >= top && py <= bottom && territory(px, py)) return true
    }
    return false
  }

  function update(wizard: Point, origin: Point, army: District['military'], neighbors: readonly District[]) {
    if (!guardians.some(g => g.hp)) return false
    const present = huntState.strays || territory(wizard.x, wizard.y) || occupied(origin.x, origin.y, army)
      || neighbors.some(d => occupied(origin.x + d.x, origin.y + d.y, d.military))
    for (const guard of guardians) {
      if (!guard.hp) continue
      const hunt = guard.guardianHunt
      if (present && (!hunt || hunt.returning)) guard.guardianHunt = { retaliateUntil: 0, focusedUntil: 0 }
      if (!present && hunt && !hunt.returning) guard.guardianHunt = { ...hunt, returning: true }
    }
    return present
  }

  function retaliate(guard: Guardian, tick: number) {
    const hunt = guard.guardianHunt
    if (!hunt || hunt.returning || tick < hunt.focusedUntil) return
    guard.guardianHunt = { retaliateUntil: tick + focusTicks, focusedUntil: tick + 2 * focusTicks }
  }

  const huntState = { guardians, strays: false, update, retaliate, get active() { return guardians.some(g => g.hp && g.guardianHunt) } }
  return huntState
}
