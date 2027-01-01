import { track } from '../analytics.ts'
import { countAction } from '../play-metrics.ts'
import { workerJob } from '../locale/en/content.ts'
import {
  armyTitle, atLimit, brushTooltip, brushWidth, changeBrushWidth, coolingDown, countdown, dropTool, emptySlot as emptySlotLabel, inspectLabel,
  legendarySpells, loadingArmy, readinessLabel, reassign, slotLabel,
} from '../locale/en/tools.ts'
import type { unitJob } from '../content/unit-jobs.ts'
import { armyUnit, armyUnitFor, swapArmySlot, type UnitSlot } from '../content/units.ts'
import { lazy } from '../lazy.ts'
import { summonLimit, type Spell } from '../progression.ts'
import { recallSkills } from '../recall.ts'
import { bindDrag } from './hotbar-drag.ts'
import type { ControlCommand } from './commands.ts'
import {
  assign, isCast, isSpell, restoreSlots, saveBindings, shortcuts, type Action, type ActiveSkill, type Army, type Bindings, type Cast, type Slots,
} from './hotbar-layout.ts'
import { portrait, recruitDescription, secondsLeft, type Portraits } from '../roster.ts'
import type { GameSnapshot, Tool } from '../world.ts'
import { brushRows, maxBrushRows, type BrushRows } from '../world-core.ts'

export const armyPicker = lazy(armyTitle, () => import('./army-picker.ts'))

export function bindHotbar(bindings: Bindings | undefined, save: () => void,
  select: (tool: Tool | undefined) => void, stop: () => void, inspect: (action: Action) => void,
  cast: (spell: Cast) => boolean, command: (command: ControlCommand) => void) {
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
  let eraserUnlocked = false
  let lessonTool: Action | undefined
  let highlighted: HTMLButtonElement | undefined
  let recruit: { kind: UnitSlot, site: number } | undefined
  let army: Army
  let portraits: readonly Portraits[]
  let recruitJob: typeof unitJob
  let spells: typeof import('./spells.ts') | undefined
  let frame: GameSnapshot | undefined
  let recallTimer: number | undefined
  const mapSpells = document.createElement('div')
  mapSpells.id = 'map-spells'
  mapSpells.setAttribute('role', 'group')
  mapSpells.ariaLabel = legendarySpells
  const legendary = new Map<Cast, HTMLButtonElement>()
  const width = document.createElement('button')
  width.id = 'brush-width'
  width.className = 'panel'
  width.ariaKeyShortcuts = 'G'
  width.ariaDescription = changeBrushWidth
  width.onclick = () => command('brushWidth')
  let rows: BrushRows = 1

  function setRows(next: BrushRows) {
    rows = next
    width.textContent = brushWidth(rows)
    width.dataset.tooltip = width.ariaLabel = brushTooltip(rows)
  }

  function cycleWidth() {
    if (bar.inert || !width.isConnected) return
    setRows(rows === maxBrushRows(army.abilities) ? 1 : brushRows[brushRows.indexOf(rows) + 1])
    track('brush_width_changed', { rows })
  }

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
    drag.bind(button, () => slots[index], () => command({ slot: index }), inspect)
  })
  info.onclick = () => {
    const tool = displayedAction()
    if (tool !== undefined && !bar.inert) inspect(tool)
  }
  toggle.onclick = () => command('army')
  function openPicker() {
    if (bar.inert || picker.open) return
    drag.cancel()
    stop()
    // Only descendants of the modal can receive pointer input.
    picker.append(bar)
    picker.showModal()
    track('menu_opened', { menu: 'army' })
    void showPicker()
  }
  picker.addEventListener('close', () => {
    if (!picker.open) {
      picker.before(bar)
      guide(lessonTool)
    }
  })

  function locked(action: Action | undefined) {
    return (action === 'eraser' || action === 'recallAll') && !eraserUnlocked
  }

  function guide(tool: Action | undefined) {
    lessonTool = tool
    const target = lessonTool === undefined ? undefined : picker.open
      ? pickerButtons?.get(lessonTool) : buttons[slots.indexOf(lessonTool)] ?? toggle
    if (highlighted === target) return
    highlighted?.removeAttribute('data-guide')
    highlighted = target
    highlighted?.setAttribute('data-guide', '')
  }

  function updateLocks() {
    buttons.forEach((button, index) => button.ariaDisabled = String(locked(slots[index])))
    pickerButtons?.forEach((button, action) => button.ariaDisabled = String(locked(action)))
  }

  function activateSlot(index: number, via: 'hotbar' | 'keyboard') {
    activate(slots[index], via, index)
  }

  function activate(action: Action | undefined, via: 'hotbar' | 'keyboard' | 'picker' | 'map', index?: number) {
    if (bar.inert || locked(action)) return
    if (action !== undefined && isCast(action)) {
      if (readiness(action)?.seconds) return countAction('spell:cooldown', 1)
      picker.close()
      if (!cast(action)) return
      if (action === 'recallAll' && slots.includes(action)) {
        clearTimeout(recallTimer)
        strip.classList.add('recalling')
        recallTimer = window.setTimeout(() => strip.classList.remove('recalling'), 220)
      }
    } else {
      recruit = undefined
      selected = action
      emptySlot = action === undefined ? index : undefined
      applySelection()
      picker.close()
    }
    if (action !== undefined) {
      const tool = typeof action === 'number' ? 'unit:' + armyUnitFor(action).contentId : action
      track('tool_selected', { tool, via })
    }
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
    const { race, slot } = armyUnit(action)
    return recruitDescription(race, slot, recruitJob(race, slot))
  }

  function icon(action: Action) {
    if (typeof action === 'number') {
      const { race, slot } = armyUnit(action)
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
    const spec = armyUnitFor(tool)
    const limit = summonLimit(spec, army.unitRanks[tool]!, army.bonuses)
    if (!limit && !spec.spawnCooldownTicks) return
    const count = frame?.deployed?.[tool] ?? 0
    const seconds = spec.spawnCooldownTicks ? secondsLeft((frame?.spawnReadyAt?.[tool] ?? 0) - (frame?.summonTick ?? frame?.tick ?? 0)) : 0
    return { active: false, seconds, capacity: limit ? count + '/' + limit : '', full: !!limit && count >= limit }
  }

  function statusLabel(status: Status | undefined) {
    return status ? readinessLabel(status.seconds, status.active, status.capacity) : ''
  }

  function updateButton(button: HTMLButtonElement, tool: Action) {
    const status = readiness(tool)
    const text = statusLabel(status)
    if (button.dataset.readiness === text) return
    button.dataset.readiness = text
    const cooling = !!status?.seconds && !status.active
    button.classList.toggle('active', !!status?.active)
    const full = status?.full
    button.classList.toggle('cooling', cooling || !!full)
    const timer = status?.seconds ? countdown(status.seconds) : ''
    const counter = button.querySelector('small')!
    const capacity = status?.capacity
    counter.classList.toggle('long-counter', (capacity?.length ?? 0) >= 7)
    counter.textContent = button.dataset.spell ? timer : button.dataset.slot
      ? [timer, capacity && capacity.length > 8 ? capacity.replace('/', '/\n') : capacity].filter(Boolean).join('\n') : text
    const { name, effect } = describe(tool)
    const label = full ? atLimit(text) : cooling ? coolingDown(text) : text
    button.dataset.tooltip = button.ariaLabel = [name, label].filter(Boolean).join(' · ')
    button.ariaDescription = button.dataset.slot ? effect + '\n' + reassign : effect
  }

  function update(next: GameSnapshot | undefined) {
    frame = next
    if (next && bar.inert) bar.inert = false
    slots.forEach((tool, i) => {
      if (tool !== undefined) updateButton(buttons[i], tool)
    })
    for (const [spell, button] of legendary) {
      button.disabled = !frame
      updateButton(button, spell)
    }
    const tool = displayedAction()
    if (picker.open) {
      pickerButtons?.forEach((button, kind) => {
        updateButton(button, kind)
        button.ariaPressed = String(kind === tool)
      })
    }
    const label = tool === undefined ? emptySlotLabel : [describe(tool).name, statusLabel(readiness(tool))].filter(Boolean).join(' · ')
    if (summary.textContent !== label) {
      summary.textContent = label
      info.ariaLabel = tool === undefined ? null : inspectLabel(label)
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
        button.ariaLabel = slotLabel(key)
        button.dataset.tooltip = emptySlotLabel
        button.ariaDescription = dropTool
        return
      }
      button.dataset.tool = String(tool)
      button.classList.toggle('spell', isCast(tool))
      button.append(icon(tool))
    })
    applySelection()
    guide(lessonTool)
  }

  async function showPicker() {
    if (!pickerButtons) {
      pickerStatus.textContent = loadingArmy
      try {
        const { renderArmy } = await armyPicker()
        if (!picker.open || pickerButtons) return
        pickerButtons = renderArmy(list, army, action => ({
          name: describe(action).name, icon: icon(action),
        }), (button, action) => drag.bind(button, () => action, () => activate(action, 'picker'), inspect), inspect)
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

  function show(next: Army, site: number, icons: readonly Portraits[], jobs: typeof unitJob | undefined, ui: typeof spells) {
    const starter = next.roster[0]
    if (!jobs && next.roster.length > 1) throw new Error('Recruit descriptions must load before showing the roster.')
    if (!ui && next.spells.size) throw new Error('Spell details must load before showing learned spells.')
    drag.cancel()
    bar.inert = true
    slots = restoreSlots(next, bindings)
    if (recruit?.site !== site) recruit = undefined
    if (!army) {
      selected = slots.includes(starter) ? starter : slots.find(action => typeof action === 'number')
    } else if (army.roster[0] !== starter) {
      if (typeof selected === 'number') selected = swapArmySlot(selected)
      if (lastUnit !== undefined) lastUnit = swapArmySlot(lastUnit)
      if (recruit) recruit = { kind: swapArmySlot(recruit.kind), site }
    } else {
      for (const kind of next.roster) {
        if (!army.roster.includes(kind)) recruit = { kind, site }
      }
    }
    const widest = maxBrushRows(next.abilities)
    if (!army || widest !== maxBrushRows(army.abilities)) {
      setRows(widest)
      if (widest === 1) width.remove()
      else strip.append(width)
    }
    army = next
    bindings = saveBindings(army, slots)
    portraits = icons
    spells = ui
    if (army.spells.has('fireball')) document.querySelector('#fireball-demo')!.replaceChildren(icon('fireball'))
    legendary.clear()
    mapSpells.replaceChildren()
    for (const id of next.spells) {
      if (!ui!.isLegendary(id)) continue
      const button = document.createElement('button')
      button.className = 'panel'
      button.dataset.spell = id
      button.append(icon(id), document.createElement('small'))
      button.onclick = () => activate(id, 'map')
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
    show, update, guide, aim, cycleWidth,
    get rows() { return rows },
    get bindings() { return bindings },
    set bindings(next: Bindings | undefined) { bindings = next },
    allowErase(allowed: boolean) {
      eraserUnlocked = allowed
      if (!eraserUnlocked && activeTool() === 'eraser' && lastUnit !== undefined) {
        selected = lastUnit
        applySelection()
      } else updateLocks()
    },
    activateSlot, openPicker,
    activateMap(index: number, via: 'hotbar' | 'keyboard') {
      const action = slots[index]
      if (frame && action !== undefined && isCast(action) && legendary.has(action)) activate(action, via)
    },
  }
}
