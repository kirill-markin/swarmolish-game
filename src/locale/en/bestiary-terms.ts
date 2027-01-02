import type { Page } from '../../bestiary-pages.ts'
import { buildingCatalogs } from '../../content/buildings.ts'
import { spellIds, type Spell } from '../../content/spells.ts'
import { armyRaces, unitCatalogs } from '../../content/units.ts'
import type { Ability } from '../../progression.ts'
import { conquestTopics, firstSteps, wizard } from './bestiary.ts'
import { buildingName, materialNames, raceName, spellText, unitName } from './content.ts'
import { deployedWorldwide, nativeTerrain } from './handbook.ts'
import { armor, penetration } from './handbook-facts.ts'
import { moveToPoint, recall, recallAll } from './tools.ts'
import { abilityLabels, sectorNames } from './upgrades.ts'

export function bestiaryTerms(): ReadonlyMap<string, Page> {
  const terms = new Map<string, Page>()
  function add(page: Page, ...names: string[]) {
    for (const name of names) terms.set(name, page)
  }

  for (const race of armyRaces) {
    add(`faction:${race}`, raceName(race))
    for (const unit of unitCatalogs[race].order) {
      const name = unitName(unit)
      const plural = name === 'Harpy' ? 'Harpies' : name === 'Lord of the Inferno' ? 'Lords of the Inferno' : name + 's'
      add(`unit:${unit.contentId}`, name, plural, plural.toLowerCase())
    }
    for (const spec of buildingCatalogs[race].byId.values()) {
      const name = buildingName(spec)
      if (name !== 'Castle' && name !== 'Gate') add(`building:${spec.contentId}`, name)
    }
  }

  for (const spell of Object.keys(spellIds) as Spell[]) {
    if (spell !== 'healing') add(`spell:${spell}`, spellText(spell).name)
  }
  for (const ability of Object.keys(abilityLabels) as Ability[]) {
    if (ability !== 'metropolis') add(`ability:${ability}`, abilityLabels[ability].name)
  }
  for (const [id, , name] of [...firstSteps, ...conquestTopics]) {
    if (id !== 'kingdom' && id !== 'armor') add(`topic:${id}`, name, name.toLowerCase())
  }
  // Link the stat headings once, leaving the repeated damage examples plain.
  add('topic:armor', armor, penetration)
  add('action:eraser', recall)
  add('action:recallAll', recallAll)
  add('action:moveWizard', moveToPoint)
  add('material:wood', materialNames.wood, 'wood', 'Wooden', 'wooden')
  add('material:stone', materialNames.stone, 'stone')
  add('topic:wizard', wizard, 'wizard')
  add('topic:terrain', nativeTerrain, 'native terrain', 'native ground')
  add('topic:walls', 'wall', 'gate', 'gates', 'Gate', 'Gates', 'walls and gates')
  add('topic:garrisons', 'garrison', 'reinforcements', 'Reinforcements')
  add('topic:limits', 'World limit', deployedWorldwide)
  add('topic:kingdom', 'Kingdom upgrades')
  add('settlement:Metropolis', 'metropolis')
  return terms
}

export const kingdomCategory = sectorNames.kingdom
