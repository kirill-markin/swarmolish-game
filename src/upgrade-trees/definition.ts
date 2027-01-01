import { unitTracks } from '../content/training-ids.ts'
import type { UnitCatalog, UnitDefinition } from '../content/units.ts'
import type { Reward, Upgrade } from '../progression.ts'

export type Point = readonly [x: number, y: number]
export type Site = Readonly<{
  id: string
  from: readonly string[]
  reward: Reward
  cost: number
}>
export type UpgradeTree = Readonly<{ sites: readonly Site[] }>

const limitCosts = [1, 3, 7, 15]

export function training(parent: Site, owner: string, tracks: Readonly<Record<string, number>>): Site[] {
  return Object.entries(tracks).flatMap(([stat, count]) => {
    const key = `${owner}.${stat}`
    return Array.from({ length: count }, (_, index): Site => {
      const id: Upgrade = `${key}.${index + 1}`
      const cost = stat === 'limit' ? limitCosts[index] : stat === 'count' ? [4, 10][index]
        : parent.cost >= 40 ? 12 : parent.cost >= 3 ? 5 : 3
      return { id, from: [index ? `${key}.${index}` : parent.id], reward: { kind: 'training', id }, cost }
    })
  })
}

function recruitCost(spec: UnitDefinition): number {
  if (spec.art === 'legendary') return 40
  if (spec.art === 'engineer' || spec.art === 'flier' || spec.race === 'demons' && spec.art === 'medic') return 3
  return spec.unlockRank <= 3 ? 1 : 2
}

export function recruitTree({ order, bySlot, race }: UnitCatalog): UpgradeTree {
  const sites = order.flatMap(spec => {
    const { slot, art, requires, summonLimits } = spec
    const from = requires === null ? [] : [bySlot.get(requires)!.art]
    const recruit: Site = { id: art, from, reward: { kind: 'unit', troop: slot }, cost: recruitCost(spec) }
    const tracks = unitTracks[race][art]
    const ranks = summonLimits && summonLimits.length > 1 ? { limit: summonLimits.length - 1, ...tracks } : tracks
    return [recruit, ...training(recruit, `${race}.${art}`, ranks)]
  })
  return { sites }
}
