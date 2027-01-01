import { unitCatalogs } from './content/units.ts'
import type { Race } from './content/races.ts'
import { futureEmblem } from './emblems.ts'
import demons from './generated/demons-portraits.webp.ts'
import humans from './generated/humans-portraits.webp.ts'
import { raceName } from './locale/en/content.ts'
import { sectorNames } from './locale/en/upgrades.ts'
import { portraitSize } from './rendering/portrait-size.ts'
import { portraitOffset } from './rendering/unit-sheet.ts'

function starterIcon(id: Race, sheet: string) {
  const catalog = unitCatalogs[id]
  const column = portraitOffset(catalog, catalog.opening.starter) / portraitSize
  return `<svg aria-hidden="true" viewBox="${column} 0 1 1" overflow="hidden">
    <image href="${sheet}" width="${catalog.order.length}" height="1"/>
  </svg>`
}

export const factionChoices = [
  { id: 'demons', name: raceName('demons'), icon: starterIcon('demons', demons) },
  { id: 'humans', name: raceName('humans'), icon: starterIcon('humans', humans) },
  ...(['technocrats', 'insects', 'undead', 'magic'] as const).map(id => ({
    id, name: sectorNames[id], icon: futureEmblem(id),
  })),
] as const
