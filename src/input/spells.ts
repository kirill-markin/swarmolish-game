import { emblem } from '../emblems.ts'
import { cooldown, duration, type Spell } from '../progression.ts'
import { spells } from '../progression-labels.ts'
import { stepMs, type GameSnapshot } from '../world.ts'
import { infoButton } from './info-button.ts'
import './spells.css'

const keys = ['Q', 'E']

export function bindSpells(cast: (spell: Spell) => void, inspect: (spell: Spell) => void) {
  const bar = document.querySelector<HTMLElement>('#spells')!
  const buttons = new Map<Spell, HTMLButtonElement>()

  function show(learned: ReadonlySet<Spell>) {
    buttons.clear()
    bar.replaceChildren()
    Array.from(learned).forEach((id, index) => {
      const button = document.createElement('button')
      const { name, effect } = spells[id]
      const key = keys[index]
      button.id = 'cast-' + id
      button.className = 'panel'
      button.ariaKeyShortcuts = key
      button.ariaLabel = name
      button.title = `${name} (${key}) · ${effect} ${duration}s · ${cooldown}s cooldown`
      button.innerHTML = emblem(id) + '<span>' + key + '</span>'
      button.onclick = e => {
        if (!e.detail || !e.ctrlKey) cast(id)
      }
      const inspectSpell = () => inspect(id)
      button.oncontextmenu = inspectSpell
      buttons.set(id, button)
      const entry = document.createElement('div')
      entry.append(button, infoButton(name, inspectSpell))
      bar.append(entry)
    })
  }

  function update({ castAt, tick }: GameSnapshot) {
    for (const [id, button] of buttons) {
      const start = castAt[id]
      if (start === undefined) continue
      const elapsed = Math.floor((tick - start) * stepMs / 1000)
      const active = elapsed < duration
      const label = elapsed >= cooldown ? button.ariaKeyShortcuts! : String((active ? duration : cooldown) - elapsed)
      if (button.lastElementChild!.textContent === label) continue
      button.lastElementChild!.textContent = label
      button.disabled = elapsed < cooldown
      button.classList.toggle('active', active)
    }
  }

  return {
    show, update,
    activate(code: string) {
      for (const button of buttons.values()) {
        if (code === 'Key' + button.ariaKeyShortcuts) button.click()
      }
    },
    hide() { bar.replaceChildren() },
  }
}
