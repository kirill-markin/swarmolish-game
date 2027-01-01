import type { Stat } from '../../battle-counts.ts'

export const kingdomTitle = 'My Kingdom'
export const closeKingdom = 'Close kingdom'
export const settlementsOwned = 'Settlements'
export const troopsAlive = 'Troops alive'
export const allTime = 'All time'
export const temporaryStats = 'Statistics are temporary. Browser storage is unavailable.'
export const groups: Record<Stat, string> = {
  summoned: 'Troops summoned',
  fallen: 'Troops fallen',
  hits: 'Hits landed',
  killed: 'Enemies defeated',
  destroyed: 'Buildings destroyed',
}
export const hits = new Map([
  ['melee', 'melee'], ['blast', 'blast'], ['arrow', 'arrow'], ['fire', 'fire'],
])
