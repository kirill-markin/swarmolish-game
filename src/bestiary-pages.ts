import type { MaterialRecipe } from './content/materials.ts'
import type { Spell } from './content/spells.ts'
import type { factionChoices } from './faction-icons.ts'
import type { Location } from './generation/campaign-base.ts'
import type { Ability } from './progression.ts'
import type { WizardAction } from './wizard-actions.ts'

export type Topic = 'wizard' | 'terrain' | 'summon' | 'army' | 'armor' | 'limits' | 'capture' | 'kingdom' | 'garrisons' | 'walls' | 'map'
type FactionId = typeof factionChoices[number]['id']
export type Page = `unit:${number}` | `building:${number}` | `faction:${FactionId}` | `spell:${Spell}`
  | `ability:${Ability}` | `action:${WizardAction}` | `material:${MaterialRecipe}` | `settlement:${Location['kind']}` | `topic:${Topic}`

export function pageCategory(page: Page) {
  if (page.startsWith('unit:')) return 'creatures'
  if (page.startsWith('building:')) return 'buildings'
  if (page.startsWith('spell:')) return 'spells'
  if (page.startsWith('settlement:')) return 'settlements'
  return 'basics'
}
