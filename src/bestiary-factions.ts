import { bestiaryIcon, type Entry } from './bestiary-icon.ts'
import type { Page } from './bestiary-pages.ts'
import { buildingCatalogs } from './content/buildings.ts'
import { materialFor } from './content/materials.ts'
import type { Race } from './content/races.ts'
import { armyRaces, unitCatalogs, unitFor, type UnitSlot } from './content/units.ts'
import { factionChoices, unitPortrait } from './faction-icons.ts'
import type { Card } from './handbook-card.ts'
import type { Row } from './handbook-damage.ts'
import { categories } from './locale/en/bestiary.ts'
import * as text from './locale/en/bestiary-factions.ts'
import { buildingName, unitName } from './locale/en/content.ts'
import { nativeTerrain, terrainBonus, terrainCombat, terrainName } from './locale/en/handbook.ts'
import { comingSoon } from './locale/en/upgrades.ts'
import './bestiary-factions.css'

export const factionCards = factionChoices.map(({ id, name, icon }): Entry => {
  const card = { page: `faction:${id}`, name, icon, category: text.factions } as const
  const race = armyRaces.find(race => race === id)
  if (!race) return { ...card, description: comingSoon, rows: [] }
  return {
    ...card, faction: race, description: text.tactics[race],
    rows: [['terrain', nativeTerrain, terrainName(race, undefined)], ['shield', terrainBonus, terrainCombat]],
  }
})

export function recruitmentRows(race: Race, slot: UnitSlot): Row[] {
  const { contentId } = unitFor(race, slot)
  const producers = [...buildingCatalogs[race].byId.values()]
    .filter(spec => 'recruit' in spec && spec.recruit?.ranks.some(rank => rank.unitId === contentId))
    .map(buildingName)
  return producers.length ? [['building', text.recruitedAt, producers.join(' / ')]] : []
}

export function appendFactionRoster(container: HTMLElement, race: Race, visit: (page: Page) => void): void {
  function group(title: string) {
    const grid = document.createElement('div')
    grid.className = 'faction-roster'
    const heading = document.createElement('small')
    heading.textContent = title
    grid.append(heading)
    container.append(grid)
    return grid
  }

  function link(page: Page, item: Pick<Card, 'name' | 'icon' | 'illustration'>) {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.page = page
    button.onclick = () => visit(page)
    button.append(bestiaryIcon(item), item.name)
    return button
  }

  const creatures = group(categories.creatures)
  for (const unit of unitCatalogs[race].order) {
    creatures.append(link(`unit:${unit.contentId}`, { name: unitName(unit), icon: unitPortrait(race, unit.slot) }))
  }
  const buildings = group(categories.buildings)
  const specs = [...buildingCatalogs[race].byId.values()].sort((a, b) => buildingName(a).localeCompare(buildingName(b)))
  for (const spec of specs) {
    const illustration = { race, recipe: spec.art, material: materialFor(spec.defaultMaterial).art }
    buildings.append(link(`building:${spec.contentId}`, { name: buildingName(spec), illustration }))
  }
}
