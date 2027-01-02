import { unitCatalogs, type UnitSlot } from './content/units.ts'
import type { Race } from './content/races.ts'
import { futureEmblem } from './emblems.ts'
import demons from './generated/demons-portraits.webp.ts'
import humans from './generated/humans-portraits.webp.ts'
import { raceName } from './locale/en/content.ts'
import { sectorNames } from './locale/en/upgrades.ts'
import { portraitSize } from './rendering/portrait-size.ts'
import { portraitOffset } from './rendering/unit-sheet.ts'

export function unitPortrait(id: Race, slot: UnitSlot) {
  const catalog = unitCatalogs[id]
  const column = portraitOffset(catalog, slot) / portraitSize
  return `<svg aria-hidden="true" viewBox="${column} 0 1 1" overflow="hidden">
    <image href="${{ humans, demons }[id]}" width="${catalog.order.length}" height="1"/>
  </svg>`
}

export const factionChoices = [
  { id: 'demons', name: raceName('demons'), icon: unitPortrait('demons', unitCatalogs.demons.opening.starter) },
  { id: 'humans', name: raceName('humans'), icon: unitPortrait('humans', unitCatalogs.humans.opening.starter) },
  ...(['technocrats', 'insects', 'undead', 'magic'] as const).map(id => ({
    id, name: sectorNames[id], icon: futureEmblem(id),
  })),
] as const
