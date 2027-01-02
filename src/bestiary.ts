import { track } from './analytics.ts'
import { buildingCatalogs, recruitAt, type BuildingSpec } from './content/buildings.ts'
import { materialFor, materialId, materialRecipes } from './content/materials.ts'
import type { Race } from './content/races.ts'
import { spellIds, type Spell } from './content/spells.ts'
import { unitJob } from './content/unit-jobs.ts'
import { armyRaces, unitCatalogs, unitFor } from './content/units.ts'
import { emblem } from './emblems.ts'
import { bombardRows, garrisonRows, ignitionRow, siteDescription, wizardActionCard } from './handbook.ts'
import { renderCard, type Card } from './handbook-card.ts'
import { spellFacts } from './handbook-spells.ts'
import { unitFacts, interval } from './handbook-units.ts'
import * as tips from './locale/en/handbook-facts.ts'
import { buildingEffectiveness, type Row } from './handbook-damage.ts'
import { isKingdomCast, type Army } from './input/hotbar-layout.ts'
import * as text from './locale/en/bestiary.ts'
import { buildingName, raceName, spellText, unitName } from './locale/en/content.ts'
import * as facts from './locale/en/handbook.ts'
import { abilityLabels, activation, automatic, kingdomActivation, limitByRank, passive, sectorNames } from './locale/en/upgrades.ts'
import { isKingdomMagic, trainedLimits, trainUnit, type Ability } from './progression.ts'
import { marker, settlementSheet } from './rendering/atlas-settlements.ts'
import { magicRange, wizardHealth } from './wizard.ts'
import './bestiary.css'

const categoryOrder = ['basics', 'materials', 'settlements', 'buildings', 'spells', 'creatures'] as const
type Category = typeof categoryOrder[number]
type Kind = keyof typeof text.settlements
type Entry = Card & { kind?: Kind }

function buildingEntry(race: Race, spec: BuildingSpec): Entry {
  const rows: Row[] = spec.materialSchedule.map(([, id], index) => {
    const recipe = materialFor(id).art
    const label = spec.art === 'gate' ? facts.gateposts : facts.material
    return [recipe, index ? text.alternative : label, facts.materialNames[recipe]]
  })
  const category = raceName(race)
  const name = buildingName(spec)
  const illustration = { race, recipe: spec.art, material: materialFor(spec.defaultMaterial).art }
  if (spec.art === 'gate') rows.unshift(['gate', tips.door, tips.doorTypes])
  if ('garrison' in spec && spec.garrison) rows.push(...garrisonRows(spec.garrison, 'tactic' in spec ? spec.tactic : undefined))
  if (spec.art === 'gate' || spec.art === 'rampart') {
    return { name, category, illustration, description: spec.art === 'gate' ? facts.gateDefense : facts.wallDefense, rows }
  }
  if (spec.recruit) {
    const recruits = spec.recruit.ranks.map(({ from }) => unitName(unitFor(race, recruitAt(spec, from, race)!)))
    rows.push(['training', facts.recruit, recruits.join(' / ')], ['time', facts.trainingTime, interval(spec.recruit.ticks)])
  }
  if ('support' in spec && spec.support) rows.push(['range', facts.supportRange, facts.distance(spec.support.range)])
  if ('bombard' in spec && spec.bombard) rows.push(...bombardRows(spec.bombard))
  if (spec.art === 'keep') rows.push(['wall', facts.fortifications, facts.collapse])
  return { name, category, illustration, description: siteDescription(spec, spec.garrison), rows }
}

function entries(section: Category, army: Army): Entry[] {
  const category = text.categories[section]
  switch (section) {
    case 'creatures': return armyRaces.flatMap(race => unitCatalogs[race].order.map(unit => {
      const figure = { race, id: unit.slot, side: 'player', stats: trainUnit(unit, army.upgrades, army.bonuses) } as const
      const sheet = unitFacts(figure, army.upgrades)
      const priority: Row[] = [['troops', limitByRank, trainedLimits(unit, army.bonuses)?.join(' → ') ?? facts.unlimited]]
      return { name: unitName(unit), category: raceName(race), description: unitJob(race, unit.slot), figure, priority, ...sheet }
    }))
    case 'spells': return (Object.keys(spellIds) as Spell[]).map(spell => {
      const { name, effect } = spellText(spell)
      return { name, category, description: effect, icon: emblem(spell), ...spellFacts(spell, army) }
    })
    case 'buildings': return armyRaces.flatMap(race =>
      Array.from(buildingCatalogs[race].byId.values(), spec => buildingEntry(race, spec)))
      .sort((a, b) => a.name.localeCompare(b.name))
    case 'settlements': return (Object.keys(text.settlements) as Kind[]).map(kind =>
      ({ name: kind, kind, category, description: text.settlements[kind], rows: [] }))
    case 'materials': return materialRecipes.map(recipe => {
      const material = materialFor(materialId[recipe])
      return { name: facts.materialNames[recipe], category, description: tips.attacks,
        illustration: { race: 'humans', recipe: 'rampart', material: recipe },
        priority: [ignitionRow(recipe)], defenses: buildingEffectiveness(material), rows: [] }
    })
    case 'basics': return [
      { name: text.wizard, category, description: text.wizardGuide, illustration: 'wizard',
        rows: [['health', facts.maxHP, facts.number(wizardHealth(army.abilities))], ['range', tips.reach, facts.distance(magicRange(army.abilities))],
          ...text.wizardRows] },
      { name: facts.nativeTerrain, category, description: text.terrainGuide,
        rows: [...armyRaces.map((race): Row => ['terrain', raceName(race), facts.terrainName(race, undefined)]),
          ['shield', facts.terrainBonus, facts.terrainCombat], ...text.terrainRows] },
      ...text.topics.map(([name, description, rows]) => ({ name, category, description, rows })),
      wizardActionCard('eraser'), wizardActionCard('recallAll'), wizardActionCard('moveWizard'),
      ...(Object.keys(abilityLabels) as Ability[]).map((id): Entry => ({
        name: abilityLabels[id].name, description: abilityLabels[id].effect, icon: emblem(id),
        category: isKingdomMagic(id) ? sectorNames.kingdom : passive,
        rows: [['magic', activation, isKingdomCast(id) ? kingdomActivation : automatic]],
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
      const title = details.querySelector('.handbook-heading')!
      title.prepend(marker({ kind: entry.kind, race: 'humans' }), marker({ kind: entry.kind, race: 'demons' }))
    }
    details.setAttribute('aria-label', entry.name)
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
