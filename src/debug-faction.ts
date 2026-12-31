import type { Race } from './content/races.ts'
import { isTrainingId } from './content/training-ids.ts'
import { restoreSlots, saveBindings, type Bindings } from './input/hotbar-layout.ts'
import { armyFor, plans, type Reward, type Rewards } from './progression.ts'

// Swap limits and matching stats with the slot. Unique traits stay on their original recruit.
function swapTraining(reward: Reward): Reward {
  if (reward.kind !== 'training') return reward
  const [race, ...parts] = reward.id.split('.')
  if (race !== 'humans' && race !== 'demons') return reward
  const id = (race === 'humans' ? 'demons.' : 'humans.') + parts.join('.')
  return isTrainingId(id) ? { kind: 'training', id } : reward
}

export function switchDebugFaction(race: Race, rewards: Rewards, bindings: Bindings | undefined) {
  const next = race === 'demons' ? 'humans' : 'demons'
  const slots = restoreSlots(armyFor(plans[race], rewards), bindings)
  const swapped = rewards.map(swapTraining)
  const hotbar = saveBindings(armyFor(plans[next], swapped), slots)
  return { race: next, rewards: swapped, hotbar } as const
}
