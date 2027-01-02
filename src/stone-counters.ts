import { armor } from './content/armor.ts'
import { resolveDamage } from './content/matchups.ts'
import { materialFor, materialId } from './content/materials.ts'
import { isLegendary } from './content/spells.ts'
import { armyUnitFor } from './content/units.ts'
import type { Rewards } from './progression.ts'

const stoneBuilding = { material: materialFor(materialId.stone), armor: armor.unarmored }

export function canDestroyStone(rewards: Rewards): boolean {
  return rewards.some(reward => {
    if (reward.kind === 'spell') return reward.id === 'giantsFist' || reward.id === 'earthquake' || isLegendary(reward.id)
    if (reward.kind !== 'unit') return false
    const unit = armyUnitFor(reward.troop)
    return unit.powers.some(power => power.shape !== 'heal' && resolveDamage(power, stoneBuilding, unit.combatRole) > 0)
  })
}
