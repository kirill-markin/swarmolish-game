import type { MaterialRecipe } from '../../content/materials.ts'
import { races, type Race } from '../../content/races.ts'
import { spellCatalog, type Spell } from '../../content/spells.ts'

export { unitName, workerJob } from './units.ts'

// Catalog names are the original English labels. Translations look up the same records by ID.
type Named = Readonly<{ contentId: number, name: string }>
export const buildingName = (building: Named): string => building.name
export const materialNames = { wood: 'Wood', stone: 'Stone' } satisfies Record<MaterialRecipe, string>
export const raceName = (race: Race): string => races[race].name
export const spellText = (spell: Spell): Pick<typeof spellCatalog[Spell], 'name' | 'effect'> => spellCatalog[spell]
