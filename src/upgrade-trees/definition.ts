import { unitTracks } from '../content/training-ids.ts'
import type { UnitArt, UnitCatalog } from '../content/units.ts'
import type { Reward, Upgrade } from '../progression.ts'

export type Point = readonly [x: number, y: number]
export type Site = Readonly<{
  id: string
  from: readonly string[]
  reward: Reward
  cost: number
}>
export type UpgradeTree = Readonly<{ sites: readonly Site[] }>

const limitCosts = [2, 6, 16, 40]

type UnitPrices = Record<UnitArt, readonly [recruit: number, training: number]>
const prices = {
  humans: {
    worker: [1, 3], infantry: [2, 3], archer: [2, 3], medic: [5, 3],
    fast: [6, 3], engineer: [4, 5], flier: [14, 5], legendary: [90, 12],
  },
  demons: {
    worker: [1, 3], archer: [2, 3], fast: [2, 3], infantry: [5, 3],
    flier: [8, 5], engineer: [4, 5], medic: [14, 5], legendary: [80, 12],
  },
} as const satisfies Record<UnitCatalog['race'], UnitPrices>

export function training(parent: Site, owner: string, tracks: Readonly<Record<string, number>>, baseCost: number): Site[] {
  return Object.entries(tracks).flatMap(([stat, count]) => {
    const key = `${owner}.${stat}`
    return Array.from({ length: count }, (_, index): Site => {
      const id: Upgrade = `${key}.${index + 1}`
      const cost = stat === 'limit' ? limitCosts[index] : stat === 'count' ? [4, 10][index]
        : key === 'demons.worker.damage' ? 2 : baseCost
      return { id, from: [index ? `${key}.${index}` : parent.id], reward: { kind: 'training', id }, cost }
    })
  })
}

export function recruitTree({ order, bySlot, race }: UnitCatalog): UpgradeTree {
  const sites = order.flatMap(spec => {
    const { slot, art, requires, summonLimits } = spec
    const from = requires === null ? [] : [bySlot.get(requires)!.art]
    const [cost, trainingCost] = prices[race][art]
    const recruit: Site = { id: art, from, reward: { kind: 'unit', troop: slot }, cost }
    const tracks = unitTracks[race][art]
    const ranks = summonLimits && summonLimits.length > 1 ? { limit: summonLimits.length - 1, ...tracks } : tracks
    return [recruit, ...training(recruit, `${race}.${art}`, ranks, trainingCost)]
  })
  return { sites }
}
