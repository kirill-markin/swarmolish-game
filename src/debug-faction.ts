import type { Race } from './content/races.ts'
import { restoreSlots, saveBindings, type Bindings } from './input/hotbar-layout.ts'
import { armyFor, plans, type Rewards } from './progression.ts'

// Debug swaps matching troop slots between rosters. Wizard spells stay learned.
export function switchDebugFaction(race: Race, rewards: Rewards, bindings: Bindings | undefined) {
  const next = race === 'demons' ? 'humans' : 'demons'
  const slots = restoreSlots(armyFor(plans[race], rewards), bindings)
  const hotbar = saveBindings(armyFor(plans[next], rewards), slots)
  return { race: next, rewards, hotbar } as const
}
