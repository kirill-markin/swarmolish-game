import type { Race } from '../content/races.ts'
import { armyRaces, armySlot, unitCatalogs } from '../content/units.ts'
import type { Reward } from '../progression.ts'
import { recruitTree, type UpgradeTree } from './definition.ts'
import { army, destruction, support } from './army.ts'

export type Sector = Race | 'army' | 'destruction' | 'support'
export const trees = {
  demons: recruitTree(unitCatalogs.demons),
  humans: recruitTree(unitCatalogs.humans),
  army, destruction, support,
} satisfies Record<Sector, UpgradeTree>

export function branches(primary: Race): Sector[] {
  return [...armyRaces[primary], 'army', 'destruction', 'support']
}

export function campaignReward(primary: Race, sector: Sector, reward: Reward): Reward {
  if (reward.kind !== 'unit') return reward
  if (sector !== 'humans' && sector !== 'demons') throw new RangeError('A recruit needs a faction')
  return { kind: 'unit', troop: armySlot(primary, sector, reward.troop) }
}
