import type { Race } from './races.ts'
import type { Point } from '../world.ts'

export type Ornament = Point & { species: 'oak' | 'pine' | 'sculpture', variant: number }

export const sculptures = ['bust', 'obelisk', 'gargoyle', 'brazier'] as const
export const sculptureVariants = 3
type OrnamentKind = 'oak' | 'pine' | typeof sculptures[number]
export const ornamentStyles = {
  humans: { avenue: 'oak', tall: 'pine', park: 'oak', court: 'oak' },
  demons: { avenue: 'bust', tall: 'obelisk', park: 'gargoyle', court: 'brazier' },
} as const satisfies Record<Race, Record<'avenue' | 'tall' | 'park' | 'court', OrnamentKind>>

export function ornament({ x, y }: Point, kind: OrnamentKind, roll: number): Ornament {
  if (kind === 'oak' || kind === 'pine') return { x, y, species: kind, variant: roll }
  const detail = (roll ^ Math.imul(x, 763) ^ Math.imul(y, 997)) >>> 0
  const variant = sculptures.indexOf(kind) * sculptureVariants + detail % sculptureVariants
  return { x, y, species: 'sculpture', variant }
}
