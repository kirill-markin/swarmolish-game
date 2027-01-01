import { track } from './analytics.ts'
import { buildingCatalogs, recruitAt, type BuildingSpec } from './content/buildings.ts'
import { materialFor, materialId, materialRecipes } from './content/materials.ts'
import type { Race } from './content/races.ts'
import { spellIds, type Spell } from './content/spells.ts'
import { unitJob } from './content/unit-jobs.ts'
import { armyRaces, unitCatalogs, unitFor } from './content/units.ts'
import { emblem } from './emblems.ts'
import { renderCard, siteDescription, spellRows, unitRows, wizardActionCard, type Card } from './handbook.ts'
import { buildingEffectivenessRow, contextualDamageRows, garrisonDamageRows, type Row } from './handbook-damage.ts'
import type { Army } from './input/hotbar-layout.ts'
import * as text from './locale/en/bestiary.ts'
import { buildingName, raceName, spellText, unitName } from './locale/en/content.ts'
import * as facts from './locale/en/handbook.ts'
import { abilityLabels, limitByRank, passive, sectorNames } from './locale/en/upgrades.ts'
import { isKingdomMagic, trainedLimits, trainUnit, type Ability } from './progression.ts'
import { marker, settlementSheet } from './rendering/atlas-settlements.ts'
import { magicRange, wizardHealth } from './wizard.ts'
import { stepMs } from './world-core.ts'
import './bestiary.css'

const categoryOrder = ['basics', 'materials', 'settlements', 'buildings', 'spells', 'creatures'] as const
type Category = typeof categoryOrder[number]
type Kind = keyof typeof text.settlements
type Entry = Card & { kind?: Kind }

function buildingEntry(race: Race, spec: BuildingSpec): Entry {
  const materials = spec.materialSchedule.map(([, id]) => facts.materialNames[materialFor(id).art])
  const rows: Row[] = [[spec.art === 'gate' ? facts.gateposts : facts.material, materials.join(' / ')]]
  const category = raceName(race)
  const name = buildingName(spec)
  const illustration = { race, recipe: spec.art, material: materialFor(spec.defaultMaterial).art }
  if ('garrison' in spec && spec.garrison) {
    rows.push([text.range, facts.distance(spec.garrison.range)])
    if (!('tactic' in spec && spec.tactic === 'beam')) rows.push(...garrisonDamageRows())
  }
  if (spec.art === 'gate' || spec.art === 'rampart') {
    return { name, category, illustration, description: spec.art === 'gate' ? facts.gateDefense : facts.wallDefense, rows }
  }
  if (spec.recruit) {
    const recruits = spec.recruit.ranks.map(({ from }) => unitName(unitFor(race, recruitAt(spec, from, race)!)))
    rows.push([facts.recruit, recruits.join(' / ')], [facts.trainingTime, facts.seconds(spec.recruit.ticks * stepMs / 1000)])
  }
  if ('support' in spec && spec.support) rows.push([facts.supportRange, facts.distance(spec.support.range)])
  if ('bombard' in spec && spec.bombard) {
    rows.push([facts.shellRange, facts.distance(spec.bombard.range)], [facts.blastRadius, facts.distance(spec.bombard.blastRadius)],
      [facts.shellDamage, facts.number(spec.bombard.damage)])
  }
  if (spec.art === 'keep') rows.push([facts.fortifications, facts.collapse])
  return { name, category, illustration, description: siteDescription(spec, spec.garrison), rows }
}

function entries(section: Category, army: Army): Entry[] {
  const category = text.categories[section]
  switch (section) {
    case 'creatures': return armyRaces.flatMap(race => unitCatalogs[race].order.map(unit => {
      const figure = { race, id: unit.slot, side: 'player', stats: trainUnit(unit, army.upgrades, army.bonuses) } as const
      const rows = unitRows(figure)
      rows.unshift([limitByRank, trainedLimits(unit, army.bonuses)?.join(' → ') ?? facts.unlimited])
      rows.push(...contextualDamageRows(figure, { army }))
      return { name: unitName(unit), category: raceName(race), description: unitJob(race, unit.slot), figure, rows }
    }))
    case 'spells': return (Object.keys(spellIds) as Spell[]).map(spell => {
      const { name, effect } = spellText(spell)
      return { name, category, description: effect, icon: emblem(spell), rows: spellRows(spell, army) }
    })
    case 'buildings': return armyRaces.flatMap(race =>
      Array.from(buildingCatalogs[race].byId.values(), spec => buildingEntry(race, spec)))
      .sort((a, b) => a.name.localeCompare(b.name))
    case 'settlements': return (Object.keys(text.settlements) as Kind[]).map(kind =>
      ({ name: kind, kind, category, description: text.settlements[kind], rows: [] }))
    case 'materials': return materialRecipes.map(recipe => {
      const material = materialFor(materialId[recipe])
      const [, description] = buildingEffectivenessRow(material)
      return { name: facts.materialNames[recipe], category, description,
        illustration: { race: 'humans', recipe: 'rampart', material: recipe },
        rows: [[facts.ignition, material.ignition ? text.flammable : text.fireproof]] }
    })
    case 'basics': return [
      { name: text.wizard, category, description: text.wizardGuide, illustration: 'wizard',
        rows: [[facts.maxHP, facts.number(wizardHealth(army.abilities))], [text.range, facts.distance(magicRange(army.abilities))]] },
      { name: facts.nativeTerrain, category, description: text.terrainGuide,
        rows: [...armyRaces.map((race): Row => [raceName(race), facts.terrainName(race, undefined)]),
          [facts.terrainBonus, facts.terrainCombat]] },
      ...text.topics.map(([name, description]) => ({ name, category, description, rows: [] })),
      wizardActionCard('eraser'), wizardActionCard('recallAll'), wizardActionCard('moveWizard'),
      ...(Object.keys(abilityLabels) as Ability[]).map(id => ({
        name: abilityLabels[id].name, description: abilityLabels[id].effect, icon: emblem(id),
        category: isKingdomMagic(id) ? sectorNames.kingdom : passive, rows: [],
      })),
    ]
  }
}

export function renderBestiary(container: HTMLElement, army: Army) {
  const book = document.createElement('div')
  book.className = 'bestiary'
  book.style.setProperty('--settlement-sheet', settlementSheet)
  const sections = document.createElement('div')
  sections.className = 'bestiary-sections'
  sections.setAttribute('role', 'group')
  sections.setAttribute('aria-label', text.sections)
  const index = document.createElement('div')
  index.className = 'bestiary-index'
  index.setAttribute('role', 'radiogroup')
  const details = document.createElement('article')
  details.tabIndex = 0

  function show(entry: Entry) {
    renderCard(details, entry)
    if (entry.kind) {
      const title = details.querySelector('h3')!
      title.prepend(marker({ kind: entry.kind, race: 'humans' }), marker({ kind: entry.kind, race: 'demons' }))
    }
    details.setAttribute('aria-label', entry.name)
    details.scrollTop = 0
  }

  function browse(category: Category) {
    for (const tab of sections.children) tab.ariaPressed = String(tab.getAttribute('data-category') === category)
    const cards = entries(category, army)
    index.setAttribute('aria-label', text.categories[category])
    index.replaceChildren(...cards.map((entry, i) => {
      const label = document.createElement('label')
      const radio = document.createElement('input')
      radio.type = 'radio'
      radio.name = 'bestiary-entry'
      radio.checked = i === 0
      radio.onchange = () => show(entry)
      label.append(radio, entry.name)
      return label
    }))
    index.scrollTop = index.scrollLeft = 0
    show(cards[0])
  }

  for (const category of categoryOrder) {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.category = category
    button.textContent = text.categories[category]
    button.onclick = () => {
      if (button.ariaPressed === 'true') return
      browse(category)
      track('bestiary_category_selected', { category })
    }
    sections.append(button)
  }
  book.append(sections, index, details)
  container.replaceChildren(book)
  browse(categoryOrder[0])
}
