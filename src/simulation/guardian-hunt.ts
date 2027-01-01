import { indexLand } from '../town-presence.ts'
import { stepMs, stride } from '../world-core.ts'
import type { GuardSnapshot, Point } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import type { District } from './civilians.ts'

export type Hunt = Readonly<{ retaliateUntil: number, focusedUntil: number, returning?: true }>
type Guardian = GuardSnapshot & { guardianHunt?: Hunt }

export const focusTicks = Math.round(20_000 / stepMs)

function assaultFront(guard: Guardian, { width, height }: Pick<BattleInput, 'width' | 'height'>) {
  // Pad all four edges for the neighboring cell counts, including units on the far boundary.
  const cell = 96, cols = Math.floor(width / cell) + 3, rows = Math.floor(height / cell) + 3
  const troops = new Uint32Array(cols * rows)
  const nearest = new Uint32Array(troops.length)
  const distance = new Float64Array(troops.length)

  function target(units: Float32Array, count: number, eligible: (i: number) => boolean) {
    troops.fill(0)
    for (let i = 0; i < count * stride; i += stride) {
      const x = units[i], y = units[i + 1]
      if (Math.abs(x) > width / 2 || Math.abs(y) > height / 2 || !eligible(i)) continue
      const key = cols * (1 + Math.floor((y + height / 2) / cell)) + 1 + Math.floor((x + width / 2) / cell)
      const d = (x - guard.x) ** 2 + (y - guard.y) ** 2
      if (!troops[key] || d < distance[key]) {
        nearest[key] = i
        distance[key] = d
      }
      troops[key]++
    }
    // Count adjacent cells so a column split across a grid line still draws the guardian.
    let largest = 0, best = Infinity, offset = -1
    for (let i = 0; i < troops.length; i++) {
      if (!troops[i]) continue
      let total = 0
      for (let j = i - cols; j <= i + cols; j += cols) total += troops[j - 1] + troops[j] + troops[j + 1]
      if (total > largest || total === largest && distance[i] < best) {
        largest = total
        best = distance[i]
        offset = nearest[i]
      }
    }
    return offset
  }
  return { guard, target }
}

export function guardianHunt(edges: Int32Array, guards: Guardian[], level: BattleInput) {
  const territory = indexLand(edges)
  // Saved posts keep their order even after one guardian falls.
  const [hunter, second] = guards.filter((_, i) => level.unitSpecs.settlement[i].art === 'legendary')
  const responder = second && assaultFront(second, level.district ?? level)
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
    if (!hunter?.hp) return false
    const present = huntState.strays || territory(wizard.x, wizard.y) || occupied(origin.x, origin.y, army)
      || neighbors.some(d => occupied(origin.x + d.x, origin.y + d.y, d.military))
    const hunt = hunter.guardianHunt
    if (present && (!hunt || hunt.returning)) hunter.guardianHunt = { retaliateUntil: 0, focusedUntil: 0 }
    if (!present && hunt && !hunt.returning) hunter.guardianHunt = { ...hunt, returning: true }
    return present
  }

  function retaliate(guard: Guardian, tick: number) {
    const hunt = guard.guardianHunt
    if (!hunt || hunt.returning || tick < hunt.focusedUntil) return
    guard.guardianHunt = { retaliateUntil: tick + focusTicks, focusedUntil: tick + 2 * focusTicks }
  }

  const huntState = { hunter, responder, strays: false, update, retaliate, get active() { return !!(hunter?.hp && hunter.guardianHunt) } }
  return huntState
}
