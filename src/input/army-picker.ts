import type { UnitSlot } from '../content/units.ts'
import type { Roster } from '../progression.ts'
import { infoButton } from './info-button.ts'
import './army-picker.css'

export function renderArmy(list: HTMLElement, roster: Roster,
  display: (tool: UnitSlot) => { name: string, icon: HTMLCanvasElement },
  select: (tool: UnitSlot) => void, inspect: (tool: UnitSlot) => void): ReadonlyMap<UnitSlot, HTMLButtonElement> {
  const buttons = new Map<UnitSlot, HTMLButtonElement>()
  list.replaceChildren(...roster.map(tool => {
    const button = document.createElement('button')
    button.className = 'panel'
    button.dataset.unit = String(tool)
    const { name, icon } = display(tool)
    const label = document.createElement('span')
    label.textContent = name
    const inspectTool = () => inspect(tool)
    button.append(icon, label, document.createElement('small'))
    button.onclick = event => {
      if (!event.detail || !event.ctrlKey) select(tool)
    }
    button.oncontextmenu = event => {
      event.preventDefault()
      inspectTool()
    }
    buttons.set(tool, button)
    const entry = document.createElement('div')
    entry.className = 'army-entry'
    entry.append(button, infoButton(name, inspectTool))
    return entry
  }))
  return buttons
}
