import { demolitionSlot } from '../content/army-slots.ts'
import { demolitionCooldownTicks } from '../content/battle-rules.ts'

export type DemolitionClock = {
  demolition?: { count: number, next: number, batches: Map<number, number> }
}

// All districts use the same clock. A wave needs at most one entry per death tick.
export function loseDemolition(state: DemolitionClock, tick: number) {
  const end = tick + demolitionCooldownTicks
  const queue = recovering(state, tick) ?? (state.demolition = { count: 0, next: end, batches: new Map() })
  queue.count++
  queue.batches.set(end, (queue.batches.get(end) ?? 0) + 1)
}

export function recovering(state: DemolitionClock, tick: number) {
  const queue = state.demolition
  if (!queue) return
  while (queue.next <= tick) {
    queue.count -= queue.batches.get(queue.next)!
    queue.batches.delete(queue.next)
    if (!queue.count) {
      delete state.demolition
      return
    }
    queue.next = queue.batches.keys().next().value!
  }
  return queue
}

export function deathCooldowns(state: DemolitionClock, tick: number) {
  const queue = recovering(state, tick)
  if (queue) return { [demolitionSlot]: { count: queue.count, next: queue.next } }
}
