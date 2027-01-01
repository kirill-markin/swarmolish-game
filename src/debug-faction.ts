import { swapArmySlot } from './content/units.ts'
import { isTrainingId } from './content/training-ids.ts'
import { restoreSlots, saveBindings, type Bindings } from './input/hotbar-layout.ts'
import { armyFor, type Reward, type Rewards } from './progression.ts'

// Swap limits and matching stats with the slot. Unique traits stay on their original recruit.
function swapReward(reward: Reward): Reward {
  if (reward.kind === 'unit') return { kind: 'unit', troop: swapArmySlot(reward.troop) }
  if (reward.kind !== 'training') return reward
  const [race, ...parts] = reward.id.split('.')
  if (race !== 'humans' && race !== 'demons') return reward
  const id = (race === 'humans' ? 'demons.' : 'humans.') + parts.join('.')
  return isTrainingId(id) ? { kind: 'training', id } : reward
}

export function switchDebugFaction(rewards: Rewards, bindings: Bindings | undefined) {
  const slots = restoreSlots(armyFor(rewards), bindings).map(action =>
    typeof action === 'number' ? swapArmySlot(action) : action)
  const swapped = rewards.map(swapReward)
  const hotbar = saveBindings(armyFor(swapped), slots)
  return { rewards: swapped, hotbar } as const
}
