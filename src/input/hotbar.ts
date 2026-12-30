import { workerJob } from '../content/races.ts'
import type { unitJob } from '../content/unit-jobs.ts'
import { unitFor, type UnitSlot } from '../content/units.ts'
import { lazy } from '../lazy.ts'
import type { Onboardings } from '../onboarding.ts'
import type { Spell } from '../progression.ts'
import { bindDrag } from './hotbar-drag.ts'
import { assign, isSpell, restoreSlots, saveBindings, shortcuts, type Action, type Army, type Bindings, type Slots } from './hotbar-layout.ts'
import { portrait, recruitDescription, secondsLeft, type Portraits } from '../roster.ts'
import type { GameSnapshot, Tool } from '../world.ts'

export const armyPicker = lazy('Army & Skills', () => import('./army-picker.ts'))
const eraser = { name: 'Eraser', effect: 'Drag to remove your troops.' }
export const eraserIcon = `<svg class="eraser-icon" viewBox="0 0 24 24" aria-hidden="true">
  <path fill="#201d2b" d="M2 14 14 2h3l6 6v3L12 22H8l-6-6z"/>
  <path fill="#ff9288" d="M9 10 15 4h1l5 5v1l-6 6z"/>
  <path fill="#de5262" d="m13 14 6-7 2 2v1l-6 6z"/>
  <path fill="#ffe1b9" d="m10 11 6-6 1 1-6 6z"/>
  <path fill="#fff1ce" d="m4 15 5-5 6 6-4 4H9z"/>
  <path fill="#bba3a1" d="m9 20 5-5 1 1-4 4z"/>
  <path fill="#674458" d="m8 11 2-2 6 6-2 2z"/>
  <path fill="#fff1ce" d="M15 19h3v2h-3zm5-2h2v2h-2z"/>
</svg>`

export function bindHotbar(bindings: Bindings | undefined, save: () => void,
  select: (tool: Tool | undefined) => void, stop: () => void, inspect: (action: Action) => void,
  cast: (spell: Spell) => void, onSwitch: () => void) {
  const bar = document.querySelector<HTMLElement>('#brushes')!
  const strip = bar.querySelector<HTMLElement>('#brush-slots')!
  const summary = bar.querySelector<HTMLElement>('#brush-selection')!
  const info = bar.querySelector<HTMLButtonElement>('#brush-info')!
  const toggle = bar.querySelector<HTMLButtonElement>('#open-army')!
  const picker = document.querySelector<HTMLDialogElement>('#army-picker')!
  const list = picker.querySelector<HTMLElement>('#army-list')!
  const pickerStatus = picker.querySelector<HTMLElement>('#army-status')!
  let pickerButtons: ReadonlyMap<Action, HTMLButtonElement> | undefined
  let slots: Slots = []
  let selected: Tool | undefined
  let emptySlot: number | undefined
  let lastUnit: UnitSlot | undefined
  let switching = false
  let eraserUnlocked = false
  let lessonTool: Tool | undefined
  let highlighted: HTMLButtonElement | undefined
  let recruit: { kind: UnitSlot, site: number } | undefined
  let switchRecruit: UnitSlot | undefined
  let army: Army
  let portraits: Portraits
  let recruitJob: typeof unitJob
  let spells: typeof import('./spells.ts') | undefined
  let frame: GameSnapshot | undefined

  const buttons = [...strip.querySelectorAll<HTMLButtonElement>('button[data-slot]')]
  const drag = bindDrag(picker, buttons, icon, (action, to) => {
    if (bar.inert || (to !== undefined && slots[to] === action)) return
    slots = assign(slots, action, to)
    bindings = saveBindings(army, slots)
    if (to === undefined && activeTool() === action) {
      selected = undefined
      emptySlot = undefined
      recruit = undefined
    }
    render()
    save()
  })
  buttons.forEach((button, index) => {
    drag.bind(button, () => slots[index], () => activateSlot(index), inspect)
  })
  info.onclick = () => {
    const tool = activeTool()
    if (tool !== undefined && !bar.inert) inspect(tool)
  }
  toggle.onclick = () => {
    if (bar.inert || picker.open) return
    drag.cancel()
    stop()
    // Only descendants of the modal can receive pointer input.
    picker.append(bar)
    picker.showModal()
    void showPicker()
  }
  picker.addEventListener('close', () => {
    if (!picker.open) {
      picker.before(bar)
      guide(lessonTool)
    }
  })

  function locked(action: Action | undefined) {
    if (action === 'eraser') return !eraserUnlocked
    return !switching && typeof action === 'number' && action !== lastUnit
  }

  function guide(tool: Tool | undefined) {
    lessonTool = typeof tool === 'number' && locked(tool) ? lastUnit : tool
    const target = lessonTool === undefined ? undefined : picker.open
      ? pickerButtons?.get(lessonTool) : buttons[slots.indexOf(lessonTool)] ?? toggle
    if (highlighted === target) return
    highlighted?.removeAttribute('data-guide')
    highlighted = target
    highlighted?.setAttribute('data-guide', '')
  }

  function showSwitchDemo() {
    const target = switchRecruit !== undefined && switchRecruit !== lastUnit && army.roster.includes(switchRecruit)
      ? switchRecruit : army.roster.findLast(kind => kind !== lastUnit)
    if (lastUnit !== undefined && target !== undefined && target !== lessonTool) {
      document.querySelector('#recruits')!.replaceChildren(portrait(portraits, lastUnit), portrait(portraits, target))
    }
    return target
  }

  function updateLocks() {
    buttons.forEach((button, index) => button.ariaDisabled = String(locked(slots[index])))
    pickerButtons?.forEach((button, action) => button.ariaDisabled = String(locked(action)))
  }

  function activateSlot(index: number) {
    activate(slots[index], index)
  }

  function activate(action: Action | undefined, index?: number) {
    if (bar.inert || locked(action)) return
    if (action !== undefined && isSpell(action)) {
      if (spells!.spellStatus(action, frame).seconds) return
      picker.close()
      cast(action)
      return
    }
    recruit = undefined
    selected = action
    emptySlot = action === undefined ? index : undefined
    if (typeof action === 'number' && lastUnit !== undefined && action !== lastUnit) onSwitch()
    applySelection()
    picker.close()
  }

  function activeTool() {
    return recruit?.kind ?? selected
  }

  function describe(action: Action) {
    if (action === 'eraser') return eraser
    if (isSpell(action)) return spells!.spellDetails(action)
    return recruitDescription(army.playerRace, action, recruitJob(army.playerRace, action))
  }

  function icon(action: Action) {
    if (typeof action === 'number') return portrait(portraits, action)
    const template = document.createElement('template')
    template.innerHTML = action === 'eraser' ? eraserIcon : spells!.spellDetails(action).icon
    return template.content.firstElementChild!
  }

  function readiness(tool: Action) {
    if (isSpell(tool)) return spells!.spellStatus(tool, frame)
    if (tool === 'eraser' || !unitFor(army.playerRace, tool).spawnCooldownTicks) return
    const seconds = secondsLeft((frame?.spawnReadyAt?.[tool] ?? 0) - (frame?.summonTick ?? frame?.tick ?? 0))
    return { active: false, seconds }
  }

  function statusLabel(status: ReturnType<typeof readiness>) {
    if (!status) return ''
    if (!status.seconds) return 'Ready'
    return (status.active ? 'Active · ' : '') + status.seconds + 's'
  }

  function updateButton(button: HTMLButtonElement, tool: Action, shortcut: string) {
    const status = readiness(tool)
    const text = statusLabel(status)
    if (button.dataset.readiness === text) return
    button.dataset.readiness = text
    const cooling = !!status?.seconds && !status.active
    button.classList.toggle('active', !!status?.active)
    button.classList.toggle('cooling', cooling)
    button.querySelector('small')!.textContent = button.dataset.slot ? (status?.seconds ? status.seconds + 's' : '') : text
    const { name, effect } = describe(tool)
    const label = cooling ? `${text} to ready` : text
    button.ariaLabel = [name, label].filter(Boolean).join(' · ')
    button.title = [name + shortcut, label, effect, button.dataset.slot && 'Drag icon to reassign.'].filter(Boolean).join(' · ')
  }

  function update(next: GameSnapshot | undefined) {
    frame = next
    if (next && bar.inert) bar.inert = false
    slots.forEach((tool, i) => {
      if (tool !== undefined) updateButton(buttons[i], tool, ` (${shortcuts[i]})`)
    })
    const tool = activeTool()
    if (picker.open) {
      pickerButtons?.forEach((button, kind) => {
        updateButton(button, kind, '')
        button.ariaPressed = String(kind === tool)
      })
    }
    const label = tool === undefined ? 'Empty slot' : [describe(tool).name, statusLabel(readiness(tool))].filter(Boolean).join(' · ')
    if (summary.textContent !== label) summary.textContent = label
  }

  function applySelection() {
    const tool = activeTool()
    if (tool !== undefined && tool !== 'eraser') lastUnit = tool
    updateLocks()
    info.hidden = tool === undefined
    if (tool !== undefined) info.ariaLabel = `Inspect ${describe(tool).name}`
    const index = tool === undefined ? emptySlot : slots.indexOf(tool)
    buttons.forEach((button, i) => button.ariaPressed = String(i === index))
    update(frame)
    select(tool)
  }

  function render() {
    if (emptySlot !== undefined && slots[emptySlot] !== undefined) emptySlot = undefined
    buttons.forEach((button, i) => {
      const tool = slots[i]
      const key = shortcuts[i]
      button.innerHTML = `<kbd aria-hidden="true">${key}</kbd><small aria-hidden="true"></small>`
      button.classList.toggle('empty', tool === undefined)
      button.classList.remove('cooling', 'active', 'spell')
      delete button.dataset.readiness
      button.ariaKeyShortcuts = key
      if (tool === undefined) {
        delete button.dataset.tool
        button.ariaLabel = `Empty slot ${key}`
        button.title = `Empty slot (${key}) · Drop a tool here`
        return
      }
      button.dataset.tool = String(tool)
      button.classList.toggle('spell', isSpell(tool))
      button.append(icon(tool))
    })
    applySelection()
  }

  async function showPicker() {
    if (!pickerButtons) {
      pickerStatus.textContent = 'Loading Army & Skills…'
      try {
        const { renderArmy } = await armyPicker()
        if (!picker.open || pickerButtons) return
        pickerButtons = renderArmy(list, army, action => ({
          name: describe(action).name, icon: icon(action),
        }), (button, action) => drag.bind(button, () => action, () => activate(action), inspect), inspect)
        updateLocks()
        pickerStatus.textContent = ''
      } catch (reason) {
        if (picker.open) pickerStatus.textContent = reason instanceof Error ? reason.message : String(reason)
        return
      }
    }
    update(frame)
    guide(lessonTool)
    const active = lessonTool ?? activeTool()
    if (active !== undefined) pickerButtons.get(active)?.scrollIntoView({ block: 'nearest' })
  }

  function show(next: Army, site: number, icons: Portraits, jobs: typeof unitJob | undefined, ui: typeof spells, pending: Onboardings) {
    const starter = next.roster[0]
    if (!jobs && next.roster.length > 1) throw new Error('Recruit descriptions must load before showing the roster.')
    if (!ui && next.spells.size) throw new Error('Spell details must load before showing learned spells.')
    drag.cancel()
    bar.inert = true
    if (!army || army.playerRace !== next.playerRace) {
      if (!army || selected === army.roster[0]) selected = starter
      lastUnit = starter
    }
    if (typeof selected === 'number' && !next.roster.includes(selected)) selected = starter
    if (lastUnit !== undefined && !next.roster.includes(lastUnit)) lastUnit = starter
    if (recruit?.site !== site || !next.roster.includes(recruit.kind)) recruit = undefined
    for (const kind of next.roster) {
      if (kind !== starter && !army?.roster.includes(kind)) recruit = { kind, site }
    }
    if (pending.switch && recruit) {
      switchRecruit = recruit.kind
      selected = lastUnit
      recruit = undefined
    }
    army = next
    slots = restoreSlots(army, bindings)
    bindings = saveBindings(army, slots)
    portraits = icons
    spells = ui
    recruitJob = jobs ?? workerJob
    frame = undefined
    pickerButtons = undefined
    list.replaceChildren()
    bar.hidden = false
    render()
    if (picker.open) void showPicker()
  }

  return {
    show, update, guide, showSwitchDemo,
    get bindings() { return bindings },
    set bindings(next: Bindings | undefined) { bindings = next },
    allowTools(access: { switch: boolean, erase: boolean }) {
      switching = access.switch
      eraserUnlocked = access.erase
      if (!eraserUnlocked && activeTool() === 'eraser' && lastUnit !== undefined) {
        selected = lastUnit
        applySelection()
      } else updateLocks()
    },
    activate(key: string) { activateSlot(shortcuts.indexOf(key)) },
    openPicker() { toggle.click() },
  }
}
