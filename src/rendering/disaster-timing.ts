import type { LegendarySpell } from '../content/spells.ts'

export const moonImpact = .23
export const meteorFlight = .14

export function meteorImpact(index: number, count: number) {
  return meteorFlight + .76 * index / count
}

export function disasterProgress(kind: LegendarySpell, t: number, meteors: number) {
  if (kind === 'moonfall') return t < moonImpact ? 0 : 1
  if (kind !== 'armageddon') return Math.min(1, 2 * t)
  // Compare against the same contact times as the painter, even across skipped frames.
  let hits = 0
  while (hits < meteors && t >= meteorImpact(hits, meteors)) hits++
  return hits === meteors ? 1 : hits / meteors
}
