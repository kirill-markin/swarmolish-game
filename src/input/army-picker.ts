import { raceName } from '../locale/en/content.ts'
import { activeSkillsTitle, assignShortcut, passiveDescription, passiveSkillsTitle } from '../locale/en/skills.ts'
import { kingdomActivation, sectorNames } from '../locale/en/upgrades.ts'
import { armyRaces, armyUnit } from '../content/units.ts'
import { emblem } from '../emblems.ts'
import { isKingdomMagic, type Ability, type Upgrade } from '../progression.ts'
import { abilityLabels, learnedTraining, trainingLabel } from '../progression-labels.ts'
import { activeSkills, type Action, type Army } from './hotbar-layout.ts'
import { infoButton } from './info-button.ts'
import './army-picker.css'

export function renderArmy(list: HTMLElement, army: Army, display: (action: Action) => { name: string, icon: Element },
  bind: (button: HTMLButtonElement, action: Action) => void, inspect: (action: Action) => void) {
  const buttons = new Map<Action, HTMLButtonElement>()
  const note = document.createElement('p')
  note.textContent = assignShortcut
  list.replaceChildren(note)

  function section(title: string, note?: string) {
    const heading = document.createElement('h3')
    heading.textContent = title
    list.append(heading)
    if (note) {
      const text = document.createElement('p')
      text.textContent = note
      list.append(text)
    }
    const grid = document.createElement('div')
    grid.className = 'army-grid'
    list.append(grid)
    return grid
  }

  function group(title: string, actions: readonly Action[]) {
    if (!actions.length) return
    const grid = section(title)
    for (const action of actions) {
      const button = document.createElement('button')
      button.className = 'panel'
      if (typeof action === 'number') button.dataset.unit = String(action)
      else button.dataset.skill = action
      const { name, icon } = display(action)
      const label = document.createElement('span')
      label.textContent = name
      button.append(icon, label, document.createElement('small'))
      bind(button, action)
      buttons.set(action, button)
      const entry = document.createElement('div')
      entry.className = 'army-entry'
      entry.append(button, infoButton(name, () => inspect(action)))
      grid.append(entry)
    }
  }
  for (const race of armyRaces) {
    group(raceName(race), army.roster.filter(id => armyUnit(id).race === race))
  }
  group(activeSkillsTitle, activeSkills(army))

  function skill(grid: HTMLElement, id: Ability | Upgrade, { name, effect }: { name: string, effect: string }) {
    const entry = document.createElement('div')
    entry.className = 'passive'
    entry.innerHTML = emblem(id) + `<div><b>${name}</b>${effect}</div>`
    grid.append(entry)
  }
  const abilities = [...army.abilities]
  const kingdom = abilities.filter(isKingdomMagic)
  if (kingdom.length) {
    const grid = section(sectorNames.kingdom, kingdomActivation)
    for (const id of kingdom) skill(grid, id, abilityLabels[id])
  }
  const training = learnedTraining(army.upgrades)
  const passives = abilities.filter(id => !isKingdomMagic(id))
  if (passives.length || training.length) {
    const grid = section(passiveSkillsTitle, passiveDescription)
    for (const id of passives) skill(grid, id, abilityLabels[id])
    for (const id of training) {
      const { owner, name, effect, step, value, trait } = trainingLabel(id, army.bonuses)
      skill(grid, id, { name: owner + ' · ' + name, effect: trait ? effect : value(step) })
    }
  }
  return buttons
}
