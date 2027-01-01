import { races, type Race } from '../../content/races.ts'
import { spellCatalog, type Spell } from '../../content/spells.ts'

export { workerJob } from '../../content/races.ts'

// Catalog names are the original English labels. Translations look up the same records by ID.
type Named = Readonly<{ contentId: number, name: string }>
export const unitName = (unit: Named): string => unit.name
export const buildingName = (building: Named): string => building.name
export const raceName = (race: Race): string => races[race].name
export const spellText = (spell: Spell): Pick<typeof spellCatalog[Spell], 'name' | 'effect'> => spellCatalog[spell]
