import type { Race } from '../content/races.ts'
import { armyRaces, armySlot } from '../content/units.ts'
import type { Reward } from '../progression.ts'
import type { UpgradeTree } from './definition.ts'
import { army } from './army.ts'
import { demons } from './demons.ts'
import { humans } from './humans.ts'

export type Sector = Race | 'army'
export const trees = { demons, humans, army } satisfies Record<Sector, UpgradeTree>

export function branches(primary: Race): Sector[] {
  return [...armyRaces[primary], 'army']
}

export function campaignReward(primary: Race, sector: Sector, reward: Reward): Reward {
  if (reward.kind !== 'unit') return reward
  if (sector === 'army') throw new RangeError('A recruit needs a faction')
  return { kind: 'unit', troop: armySlot(primary, sector, reward.troop) }
}
