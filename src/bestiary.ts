import { track } from './analytics.ts'
import { bestiaryIcon, type Entry } from './bestiary-icon.ts'
import { armor } from './content/armor.ts'
import { buildingCatalogs, recruitAt, type BuildingSpec } from './content/buildings.ts'
import { materialFor, materialId, materialRecipes } from './content/materials.ts'
import type { Race } from './content/races.ts'
import { spellCatalog, spellIds, type Spell } from './content/spells.ts'
import { unitJob } from './content/unit-jobs.ts'
import { armyRaces, unitCatalogs, unitFor } from './content/units.ts'
import { emblem } from './emblems.ts'
import { bombardRows, garrisonRows, ignitionRow, siteDescription, wizardActionCard } from './handbook.ts'
import { renderCard } from './handbook-card.ts'
import { spellFacts } from './handbook-spells.ts'
import { unitFacts, interval } from './handbook-units.ts'
import * as tips from './locale/en/handbook-facts.ts'
import { armorRow, buildingEffectiveness, type Row } from './handbook-damage.ts'
import { isKingdomCast, type Army } from './input/hotbar-layout.ts'
import * as text from './locale/en/bestiary.ts'
import { buildingName, raceName, spellText, unitName } from './locale/en/content.ts'
import * as facts from './locale/en/handbook.ts'
import { abilityLabels, activation, automatic, kingdomActivation, limitByRank, passive, passives, sectorNames } from './locale/en/upgrades.ts'
import { isKingdomMagic, trainedLimits, trainUnit, type Ability } from './progression.ts'
import { marker, settlementSheet } from './rendering/atlas-settlements.ts'
import { magicRange, wizardHealth } from './wizard.ts'
import './bestiary.css'

const categoryOrder = ['basics', 'settlements', 'buildings', 'spells', 'creatures'] as const
type Category = typeof categoryOrder[number]
type Group = { title: string, cards: Entry[] }

function buildingEntry(race: Race, spec: BuildingSpec): Entry {
  const rows: Row[] = spec.materialSchedule.map(([, id], index) => {
    const recipe = materialFor(id).art
    const label = spec.art === 'gate' ? facts.gateposts : facts.material
    return [recipe, index ? text.alternative : label, facts.materialNames[recipe]]
  })
  const category = raceName(race)
  const name = buildingName(spec)
  const illustration = { race, recipe: spec.art, material: materialFor(spec.defaultMaterial).art }
  rows.unshift(armorRow(spec.armor))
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

function basics(army: Army): Group[] {
  const category = text.categories.basics
  const topics = (items: typeof text.firstSteps) =>
    items.map(([symbol, name, description, rows]) => ({ symbol, name, category, description, rows }))
  const abilities = Object.keys(abilityLabels) as Ability[]
  function ability(id: Ability): Entry {
    return {
      name: abilityLabels[id].name, description: abilityLabels[id].effect, icon: emblem(id),
      category: isKingdomMagic(id) ? sectorNames.kingdom : passive,
      rows: [['magic', activation, isKingdomCast(id) ? kingdomActivation : automatic]],
    }
  }
  return [
    { title: text.gettingStarted, cards: [
      { name: text.wizard, category, description: text.wizardGuide, illustration: 'wizard',
        rows: [['health', facts.maxHP, facts.number(wizardHealth(army.abilities))], ['range', tips.reach, facts.distance(magicRange(army.abilities))],
          ...text.wizardRows] },
      ...topics(text.firstSteps),
    ] },
    { title: text.materials, cards: materialRecipes.map((recipe): Entry => ({
      name: facts.materialNames[recipe], category: text.materials, description: tips.attacks, symbol: recipe,
      illustration: { race: 'humans', recipe: 'rampart', material: recipe },
      priority: [ignitionRow(recipe)], defenses: buildingEffectiveness({ material: materialFor(materialId[recipe]), armor: armor.unarmored }), rows: [],
    })) },
    { title: text.conquest, cards: [
      { name: facts.nativeTerrain, category, description: text.terrainGuide, symbol: 'terrain',
        rows: [...armyRaces.map((race): Row => ['terrain', raceName(race), facts.terrainName(race, undefined)]),
          ['shield', facts.terrainBonus, facts.terrainCombat], ...text.terrainRows] },
      ...topics(text.conquestTopics),
    ] },
    { title: text.actions, cards: [wizardActionCard('eraser'), wizardActionCard('recallAll'), wizardActionCard('moveWizard')] },
    { title: passives, cards: abilities.filter(id => !isKingdomMagic(id)).map(ability) },
    { title: text.kingdomMagic, cards: abilities.filter(isKingdomMagic).map(ability) },
  ]
}

function groups(section: Category, army: Army): Group[] {
  const category = text.categories[section]
  switch (section) {
    case 'basics': return basics(army)
    case 'creatures': return armyRaces.map(race => ({
      title: raceName(race),
      cards: unitCatalogs[race].order.map(unit => {
        const figure = { race, id: unit.slot, side: 'player', stats: trainUnit(unit, army.upgrades, army.bonuses) } as const
        const priority: Row[] = [['troops', limitByRank, trainedLimits(unit, army.bonuses)?.join(' → ') ?? facts.unlimited]]
        return { name: unitName(unit), category: raceName(race), description: unitJob(race, unit.slot), figure, priority,
          ...unitFacts(figure, army.upgrades) }
      }),
    }))
    case 'buildings': return armyRaces.map(race => ({
      title: raceName(race),
      cards: Array.from(buildingCatalogs[race].byId.values(), spec => buildingEntry(race, spec))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    case 'spells': return (Object.keys(facts.tiers) as (keyof typeof facts.tiers)[]).map(tier => ({
      title: facts.tiers[tier],
      cards: (Object.keys(spellIds) as Spell[]).filter(spell => spellCatalog[spell].tier === tier).map(spell => {
        const { name, effect } = spellText(spell)
        return { name, category, description: effect, icon: emblem(spell), ...spellFacts(spell, army) }
      }),
    }))
    case 'settlements': return text.settlementGroups.map(({ title, kinds }) => ({
      title, cards: kinds.map(kind => ({ name: kind, kind, category, description: text.settlements[kind], rows: [] })),
    }))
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
    const chapters = groups(category, army)
    const first = chapters[0].cards[0]
    index.setAttribute('aria-label', text.categories[category])
    index.replaceChildren(...chapters.map(({ title, cards }) => {
      const group = document.createElement('div')
      group.className = 'bestiary-group'
      group.setAttribute('role', 'group')
      group.ariaLabel = title
      const heading = document.createElement('small')
      heading.textContent = title
      const list = document.createElement('div')
      for (const entry of cards) {
        const label = document.createElement('label')
        const radio = document.createElement('input')
        radio.type = 'radio'
        radio.name = 'bestiary-entry'
        radio.checked = entry === first
        radio.onchange = () => show(entry)
        label.append(radio, bestiaryIcon(entry), entry.name)
        list.append(label)
      }
      group.append(heading, list)
      return group
    }))
    index.scrollTop = index.scrollLeft = 0
    show(first)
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
