import type { Race } from './content/races.ts'
import { isSpell, restoreSlots, saveBindings, type Bindings } from './input/hotbar-layout.ts'
import { armyFor, plans, type Rewards, type Spell } from './progression.ts'

// Unit slots match across the two rosters. Spells correspond by position in their branch.
export function switchDebugFaction(race: Race, rewards: Rewards, bindings: Bindings | undefined) {
  const next = race === 'demons' ? 'humans' : 'demons'
  const counterpart = (id: Spell): Spell => id === 'haste' ? (next === 'humans' ? 'aegis' : 'fury') : 'haste'
  const purchases = rewards.map(reward => reward.kind === 'spell' ? { ...reward, id: counterpart(reward.id) } : reward)
  const slots = restoreSlots(armyFor(plans[race], rewards), bindings)
  const hotbar = saveBindings(armyFor(plans[next], purchases), slots.map(action =>
    action !== undefined && isSpell(action) ? counterpart(action) : action))
  return { race: next, rewards: purchases, hotbar } as const
}
