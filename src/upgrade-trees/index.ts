import type { Race } from '../content/races.ts'
import { armyRaces, armySlot, unitCatalogs, type UnitSlot } from '../content/units.ts'
import type { Reward, Rewards } from '../progression.ts'
import { recruitTree, type UpgradeTree } from './definition.ts'
import { army, destruction, kingdom, support } from './army.ts'

export type Sector = Race | 'army' | 'destruction' | 'support' | 'kingdom'
export const trees = {
  demons: recruitTree(unitCatalogs.demons),
  humans: recruitTree(unitCatalogs.humans),
  army, destruction, support, kingdom,
} satisfies Record<Sector, UpgradeTree>

export function branches(): Sector[] {
  return [...armyRaces, 'army', 'destruction', 'support', 'kingdom']
}

export function campaignReward(sector: Sector, reward: Reward): Reward {
  if (reward.kind !== 'unit') return reward
  if (sector !== 'humans' && sector !== 'demons') throw new RangeError('A recruit needs a faction')
  return { kind: 'unit', troop: armySlot(sector, reward.troop) }
}

export function maxSkillRewards(starter: UnitSlot): Rewards {
  const rewards = branches().flatMap(sector => trees[sector].sites.map(({ reward }) => campaignReward(sector, reward)))
  return [{ kind: 'unit', troop: starter }, ...rewards.filter(reward => reward.kind !== 'unit' || reward.troop !== starter)]
}
