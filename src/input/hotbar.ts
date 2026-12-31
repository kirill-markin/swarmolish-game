import { workerJob } from '../content/races.ts'
import type { unitJob } from '../content/unit-jobs.ts'
import { armyUnit, armyUnitFor, type UnitSlot } from '../content/units.ts'
import { lazy } from '../lazy.ts'
import type { Onboardings } from '../onboarding.ts'
import type { Spell } from '../progression.ts'
import { recallSkills } from '../recall.ts'
import { bindDrag } from './hotbar-drag.ts'
import {
  assign, isCast, isSpell, restoreSlots, saveBindings, shortcuts, type Action, type ActiveSkill, type Army, type Bindings, type Cast, type Slots,
} from './hotbar-layout.ts'
import { portrait, recruitDescription, secondsLeft, type Portraits } from '../roster.ts'
import type { GameSnapshot, Tool } from '../world.ts'

export const armyPicker = lazy('Army & Skills', () => import('./army-picker.ts'))

export function bindHotbar(bindings: Bindings | undefined, save: () => void,
  select: (tool: Tool | undefined) => void, stop: () => void, inspect: (action: Action) => void,
  cast: (spell: Cast) => boolean, onSwitch: () => void) {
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
  let aiming: Spell | undefined
  let emptySlot: number | undefined
  let lastUnit: UnitSlot | undefined
  let switching = false
  let eraserUnlocked = false
  let lessonTool: Tool | undefined
  let highlighted: HTMLButtonElement | undefined
  let recruit: { kind: UnitSlot, site: number } | undefined
  let switchRecruit: UnitSlot | undefined
  let army: Army
  let portraits: readonly Portraits[]
  let recruitJob: typeof unitJob
  let spells: typeof import('./spells.ts') | undefined
  let frame: GameSnapshot | undefined
  let recallTimer: number | undefined
  const mapSpells = document.createElement('div')
  mapSpells.id = 'map-spells'
  mapSpells.setAttribute('role', 'group')
  mapSpells.ariaLabel = 'Legendary spells'
  const legendary = new Map<Cast, HTMLButtonElement>()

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
    const tool = displayedAction()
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
    if (action === 'eraser' || action === 'recallAll') return !eraserUnlocked
    if (typeof action !== 'number') return false
    return !switching && action !== lastUnit && action !== army.roster[0]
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
      document.querySelector('#recruits')!.replaceChildren(icon(lastUnit), icon(target))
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
    if (action !== undefined && isCast(action)) {
      if (readiness(action)?.seconds) return
      picker.close()
      if (cast(action) && action === 'recallAll' && slots.includes(action)) {
        clearTimeout(recallTimer)
        strip.classList.add('recalling')
        recallTimer = window.setTimeout(() => strip.classList.remove('recalling'), 220)
      }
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

  function displayedAction() {
    return aiming ?? activeTool()
  }

  function skill(action: ActiveSkill) {
    return isSpell(action) ? spells!.spellDetails(action, army.upgrades) : recallSkills[action]
  }

  function describe(action: Action) {
    if (typeof action === 'string') return skill(action)
    const { race, slot } = armyUnit(army.playerRace, action)
    return recruitDescription(race, slot, recruitJob(race, slot))
  }

  function icon(action: Action) {
    if (typeof action === 'number') {
      const { race, slot } = armyUnit(army.playerRace, action)
      return portrait(portraits.find(page => page.race === race)!, slot)
    }
    const template = document.createElement('template')
    template.innerHTML = skill(action).icon
    return template.content.firstElementChild!
  }

  type Status = { active: boolean, seconds: number, capacity?: string, full?: boolean }
  function readiness(tool: Action): Status | undefined {
    if (isSpell(tool)) return spells!.spellStatus(tool, frame, army)
    if (typeof tool !== 'number') return
    const spec = armyUnitFor(army.playerRace, tool)
    const limit = spec.summonLimits?.[army.unitRanks[tool]! - 1]
    if (!limit && !spec.spawnCooldownTicks) return
    const count = frame?.deployed?.[tool] ?? 0
    const seconds = spec.spawnCooldownTicks ? secondsLeft((frame?.spawnReadyAt?.[tool] ?? 0) - (frame?.summonTick ?? frame?.tick ?? 0)) : 0
    return { active: false, seconds, capacity: limit ? count + '/' + limit : '', full: !!limit && count >= limit }
  }

  function statusLabel(status: Status | undefined) {
    if (!status) return ''
    const { capacity } = status
    if (!status.seconds) return capacity || 'Ready'
    return (capacity ? capacity + ' · ' : status.active ? 'Active · ' : '') + status.seconds + 's'
  }

  function updateButton(button: HTMLButtonElement, tool: Action, shortcut: string) {
    const status = readiness(tool)
    const text = statusLabel(status)
    if (button.dataset.readiness === text) return
    button.dataset.readiness = text
    const cooling = !!status?.seconds && !status.active
    button.classList.toggle('active', !!status?.active)
    const full = status?.full
    button.classList.toggle('cooling', cooling || !!full)
    const timer = status?.seconds ? status.seconds + 's' : ''
    button.querySelector('small')!.textContent = button.dataset.spell ? timer : button.dataset.slot
      ? [timer, status?.capacity].filter(Boolean).join('\n') : text
    const { name, effect } = describe(tool)
    const label = full ? text + ' · Limit reached' : cooling ? `${text} to ready` : text
    button.ariaLabel = [name, label].filter(Boolean).join(' · ')
    button.title = [name + shortcut, label, effect, button.dataset.slot && 'Drag icon to reassign.'].filter(Boolean).join(' · ')
  }

  function update(next: GameSnapshot | undefined) {
    frame = next
    if (next && bar.inert) bar.inert = false
    slots.forEach((tool, i) => {
      if (tool !== undefined) updateButton(buttons[i], tool, ` (${shortcuts[i]})`)
    })
    for (const [spell, button] of legendary) {
      button.disabled = !frame
      updateButton(button, spell, '')
    }
    const tool = displayedAction()
    if (picker.open) {
      pickerButtons?.forEach((button, kind) => {
        updateButton(button, kind, '')
        button.ariaPressed = String(kind === tool)
      })
    }
    const label = tool === undefined ? 'Empty slot' : [describe(tool).name, statusLabel(readiness(tool))].filter(Boolean).join(' · ')
    if (summary.textContent !== label) {
      summary.textContent = label
      info.ariaLabel = tool === undefined ? null : `Inspect ${label}`
    }
  }

  function aim(spell: Spell | undefined) {
    aiming = spell
    strip.classList.remove('recalling')
    const tool = displayedAction()
    info.disabled = tool === undefined
    const index = tool === undefined ? emptySlot : slots.indexOf(tool)
    buttons.forEach((button, i) => button.ariaPressed = String(i === index))
    update(frame)
  }

  function applySelection() {
    const tool = activeTool()
    if (tool !== undefined && tool !== 'eraser') lastUnit = tool
    updateLocks()
    aim(undefined)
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
      button.classList.toggle('spell', isCast(tool))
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
    const active = lessonTool ?? displayedAction()
    if (active !== undefined) pickerButtons.get(active)?.scrollIntoView({ block: 'nearest' })
  }

  function show(next: Army, site: number, icons: readonly Portraits[], jobs: typeof unitJob | undefined, ui: typeof spells, pending: Onboardings) {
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
      if (army && !army.roster.includes(kind)) recruit = { kind, site }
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
    legendary.clear()
    mapSpells.replaceChildren()
    for (const id of next.spells) {
      if (!ui!.isLegendary(id)) continue
      const button = document.createElement('button')
      button.className = 'panel'
      button.dataset.spell = id
      button.append(icon(id), document.createElement('small'))
      button.onclick = () => activate(id)
      legendary.set(id, button)
      mapSpells.append(button)
    }
    if (legendary.size) document.body.append(mapSpells)
    else mapSpells.remove()
    recruitJob = jobs ?? workerJob
    frame = undefined
    pickerButtons = undefined
    list.replaceChildren()
    bar.hidden = false
    render()
    if (picker.open) void showPicker()
  }

  return {
    show, update, guide, showSwitchDemo, aim,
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
    activateMap(key: string) {
      const action = slots[shortcuts.indexOf(key)]
      if (action !== undefined && isCast(action)) legendary.get(action)?.click()
    },
    openPicker() { toggle.click() },
  }
}
