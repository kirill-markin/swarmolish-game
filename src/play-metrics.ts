import type { Action, LastAction } from './analytics-schema.ts'

let pending: Map<Action, number> | undefined
export let lastAction: LastAction = 'none'

export function noteAction(action: LastAction) {
  if (pending) lastAction = action
}

export function countAction(action: Action, amount: number) {
  if (!pending) return
  pending.set(action, (pending.get(action) ?? 0) + amount)
  lastAction = action
}

export function startActions() {
  pending = new Map()
  lastAction = 'none'
}

export function stopActions() {
  pending = undefined
  lastAction = 'none'
}

export function takeActions() {
  if (!pending?.size) return
  const counts = Object.fromEntries(pending)
  pending.clear()
  return counts
}
