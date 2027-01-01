import { armyUnitFor } from '../content/units.ts'
import { spellIds, type armyFor, type Spell } from '../progression.ts'
import type { Tool } from '../world.ts'

export const shortcuts = '12345QERFZXCV'
export type Army = ReturnType<typeof armyFor>
export type Cast = Spell | 'recallAll'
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
  return isCast(action) && action !== 'recallAll'
}

export const recallAllId = -2
function contentId(action: Action) {
  if (action === 'eraser') return 0
  if (action === 'recallAll') return recallAllId
  if (isSpell(action)) return spellIds[action]
  return armyUnitFor(action).contentId
}

export function activeSkills(army: Army): ActiveSkill[] {
  return ['eraser', 'recallAll', ...army.spells]
}

function actions(army: Army): Action[] {
  return [...activeSkills(army), ...army.roster]
}

export function saveBindings(army: Army, slots: Slots): Bindings {
  // A missing binding is a new unlock. An explicit -1 keeps a removed action off the bar.
  return Object.fromEntries(actions(army).map(action => [contentId(action), slots.indexOf(action)]))
}

export function restoreSlots(army: Army, bindings: Bindings | undefined): Slots {
  const slots = new Array<Action | undefined>(shortcuts.length).fill(undefined)
  const added: Action[] = []
  for (const action of actions(army)) {
    const index = bindings?.[contentId(action)]
    if (index === undefined) added.push(action)
    else if (index >= 0) slots[index] = action
  }
  for (const action of added) {
    const preferred = isCast(action) ? slots.indexOf(undefined, shortcuts.indexOf('Q')) : -1
    const index = preferred >= 0 ? preferred : slots.indexOf(undefined)
    if (index >= 0) slots[index] = action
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
