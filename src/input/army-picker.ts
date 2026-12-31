import { races } from '../content/races.ts'
import { armyRaces, armyUnit } from '../content/units.ts'
import { emblem } from '../emblems.ts'
import type { Ability, Upgrade } from '../progression.ts'
import { abilityLabels, upgrades } from '../progression-labels.ts'
import { activeSkills, type Action, type Army } from './hotbar-layout.ts'
import { infoButton } from './info-button.ts'
import './army-picker.css'

export function renderArmy(list: HTMLElement, army: Army, display: (action: Action) => { name: string, icon: Element },
  bind: (button: HTMLButtonElement, action: Action) => void, inspect: (action: Action) => void) {
  const buttons = new Map<Action, HTMLButtonElement>()
  list.innerHTML = '<p>Drag an icon to a shortcut. Drag it off the bar to clear it.</p>'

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
  for (const race of armyRaces[army.playerRace]) {
    group(races[race].name, army.roster.filter(id => armyUnit(army.playerRace, id).race === race))
  }
  group('Active skills', activeSkills(army))

  const training = (Object.keys(upgrades) as Upgrade[]).filter(id => army.upgrades[id] > 0)
  if (army.abilities.size || training.length) {
    const grid = section('Passive skills', 'Always active. No shortcut needed.')
    function passive(id: Ability | Upgrade, name: string, effect: string) {
      const entry = document.createElement('div')
      entry.className = 'passive'
      entry.innerHTML = emblem(id) + `<div><b>${name}</b>${effect}</div>`
      grid.append(entry)
    }
    for (const id of army.abilities) {
      const { name, effect } = abilityLabels[id]
      passive(id, name, effect)
    }
    for (const id of training) {
      const { name, effect, value } = upgrades[id]
      passive(id, name, effect + ' · ' + value(army.upgrades[id]))
    }
  }
  return buttons
}
