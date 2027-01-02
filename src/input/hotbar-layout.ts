import { armyUnitFor } from '../content/units.ts'
import { abilityIds, spellIds, type Ability, type armyFor, type Spell } from '../progression.ts'
import type { Tool } from '../world.ts'

export const shortcuts = '12345QERTFZXCV'
// Saves store key indices. Append new keys here regardless of their position on screen.
const savedKeys = '12345QERFZXCVT'

export type Army = ReturnType<typeof armyFor>
const kingdomCasts = ['raiseSettlement', 'transfiguration', 'teleport', 'capital', 'alliance', 'divineConquest'] as const satisfies readonly Ability[]
export type KingdomCast = typeof kingdomCasts[number]
export type Cast = Spell | KingdomCast | 'recallAll' | 'moveWizard'
export type Action = Tool | Cast
export type ActiveSkill = Extract<Action, string>
export type Slots = readonly (Action | undefined)[]
export type Bindings = Readonly<Record<number, number>>

export function shortcutForCode(code: string): string | undefined {
  const key = /^(?:Digit|Numpad|Key)([A-Z0-9])$/.exec(code)?.[1]
  return key && shortcuts.includes(key) ? key : undefined
}

export function isCast(action: Action): action is Cast {
  return typeof action === 'string' && action !== 'eraser'
}

export function isSpell(action: Action): action is Spell {
  return typeof action === 'string' && Object.hasOwn(spellIds, action)
}

export function isKingdomCast(action: Action | Ability): action is KingdomCast {
  return kingdomCasts.some(id => action === id)
}

export const moveWizardId = -3
function contentId(action: Action) {
  if (action === 'eraser') return 0
  if (action === 'recallAll') return -2
  if (action === 'moveWizard') return moveWizardId
  if (isSpell(action)) return spellIds[action]
  if (isKingdomCast(action)) return abilityIds[action]
  return armyUnitFor(action).contentId
}

export function activeSkills(army: Army): ActiveSkill[] {
  return ['eraser', 'recallAll', 'moveWizard', ...army.spells, ...kingdomCasts.filter(id => army.abilities.has(id))]
}

function actions(army: Army): Action[] {
  return [...activeSkills(army), ...army.roster]
}

export function saveBindings(army: Army, slots: Slots): Bindings {
  // A missing binding is a new unlock. An explicit -1 keeps a removed action off the bar.
  return Object.fromEntries(actions(army).map(action => {
    const slot = slots.indexOf(action)
    return [contentId(action), slot < 0 ? -1 : savedKeys.indexOf(shortcuts[slot])]
  }))
}

export function restoreSlots(army: Army, bindings: Bindings | undefined): Slots {
  const slots = new Array<Action | undefined>(shortcuts.length).fill(undefined)
  const added = new Set<Action>()
  for (const action of actions(army)) {
    const saved = bindings?.[contentId(action)]
    if (saved === undefined) added.add(action)
    else if (saved >= 0) slots[shortcuts.indexOf(savedKeys[saved])] = action
  }
  const defaults = [['eraser', '1'], [army.roster[0], '2'], ['recallAll', 'Q'], ['moveWizard', 'E']] as const
  for (const [action, key] of defaults) {
    const index = shortcuts.indexOf(key)
    if (slots[index] === undefined && added.delete(action)) slots[index] = action
  }
  for (const action of added) {
    const index = slots.indexOf(undefined)
    if (index < 0) break
    slots[index] = action
  }
  return slots
}

export function assign(slots: Slots, action: Action, target: number | undefined): Slots {
  const from = slots.indexOf(action)
  const next = slots.slice()
  if (from >= 0) next[from] = target === undefined ? undefined : slots[target]
  if (target !== undefined) next[target] = action
  return next
}
