import { unitFor } from '../content/units.ts'
import { spellIds, type armyFor, type Spell } from '../progression.ts'
import type { Tool } from '../world.ts'

export const shortcuts = '12345QERFZXCV'
// Saved indices 5–9 used to be 6–0. Keep Q and E at 10 and 11.
const savedSlots = [...'12345RFZXCQEV'].map(key => shortcuts.indexOf(key))
export type Army = ReturnType<typeof armyFor>
export type Action = Tool | Spell
export type Slots = readonly (Action | undefined)[]
export type Bindings = Readonly<Record<number, number>>

export function shortcutForCode(code: string): string | undefined {
  const key = /^(?:Digit|Numpad|Key)([A-Z0-9])$/.exec(code)?.[1]
  return key && shortcuts.includes(key) ? key : undefined
}

export function isSpell(action: Action): action is Spell {
  return typeof action === 'string' && action !== 'eraser'
}

// Zero and -1 follow the Eraser and starter across faction changes. All purchases use permanent content IDs.
function contentId(army: Army, action: Action) {
  if (action === 'eraser') return 0
  if (isSpell(action)) return spellIds[action]
  return action === army.roster[0] ? -1 : unitFor(army.playerRace, action).contentId
}

function actions(army: Army): Action[] {
  return ['eraser', ...army.spells, ...army.roster]
}

export function saveBindings(army: Army, slots: Slots): Bindings {
  // A missing binding is a new unlock. An explicit -1 keeps a removed action off the bar.
  return Object.fromEntries(actions(army).map(action => [contentId(army, action), savedSlots.indexOf(slots.indexOf(action))]))
}

export function restoreSlots(army: Army, bindings: Bindings | undefined): Slots {
  const slots = new Array<Action | undefined>(shortcuts.length).fill(undefined)
  const added: Action[] = []
  for (const action of actions(army)) {
    const index = bindings?.[contentId(army, action)]
    if (index === undefined) added.push(action)
    else if (index >= 0) slots[savedSlots[index]] = action
  }
  for (const action of added) {
    const preferred = isSpell(action) ? slots.indexOf(undefined, shortcuts.indexOf('Q')) : -1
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
