import { workerJob, type Race } from '../content/races.ts'
import type { unitJob } from '../content/unit-jobs.ts'
import { unitCatalogs, unitFor, type UnitSlot } from '../content/units.ts'
import { lazy } from '../lazy.ts'
import type { Roster } from '../progression.ts'
import { portrait, recruitDescription, secondsLeft, type Portraits } from '../roster.ts'
import type { GameSnapshot, Tool } from '../world.ts'

const digits = '1234567890'
export const armyPicker = lazy('army picker', () => import('./army-picker.ts'))
const eraser = { name: 'Eraser', effect: 'Drag to remove your troops.' }
const eraserIcon = `<svg viewBox="0 0 24 24" aria-hidden="true">
  <path fill="#201d2b" d="M2 14 14 2h3l6 6v3L12 22H8l-6-6z"/>
  <path fill="#ff9288" d="M9 10 15 4h1l5 5v1l-6 6z"/>
  <path fill="#de5262" d="m13 14 6-7 2 2v1l-6 6z"/>
  <path fill="#ffe1b9" d="m10 11 6-6 1 1-6 6z"/>
  <path fill="#fff1ce" d="m4 15 5-5 6 6-4 4H9z"/>
  <path fill="#bba3a1" d="m9 20 5-5 1 1-4 4z"/>
  <path fill="#674458" d="m8 11 2-2 6 6-2 2z"/>
  <path fill="#fff1ce" d="M15 19h3v2h-3zm5-2h2v2h-2z"/>
</svg>`

export function bindHotbar(select: (tool: Tool | undefined) => void, stop: () => void, inspect: (tool: Tool) => void,
  onSwitch: () => void) {
  const bar = document.querySelector<HTMLElement>('#brushes')!
  const strip = bar.querySelector<HTMLElement>('#brush-slots')!
  const summary = bar.querySelector<HTMLElement>('#brush-selection')!
  const info = bar.querySelector<HTMLButtonElement>('#brush-info')!
  const toggle = bar.querySelector<HTMLButtonElement>('#open-army')!
  const picker = document.querySelector<HTMLDialogElement>('#army-picker')!
  const list = picker.querySelector<HTMLElement>('#army-list')!
  const pickerStatus = picker.querySelector<HTMLElement>('#army-status')!
  let pickerButtons: ReadonlyMap<UnitSlot, HTMLButtonElement> | undefined
  const slots = new Array<Tool | undefined>(digits.length).fill(undefined)
  slots[0] = 'eraser'
  let selected = 1
  let lastUnit: UnitSlot | undefined
  let switching = false
  let eraserUnlocked = false
  let overflow: UnitSlot | undefined
  let recruit: { kind: UnitSlot, site: number } | undefined
  let race: Race
  let portraits: Portraits
  let recruitJob: typeof unitJob
  let available: Roster = []
  let frame: GameSnapshot | undefined
  let drag: { id: number, from: number, x: number, y: number, icon: Element } | undefined
  let target: HTMLButtonElement | undefined
  let moved = false

  const buttons = [...strip.querySelectorAll<HTMLButtonElement>('button[data-slot]')]
  buttons.forEach((button, index) => {
    button.onclick = e => {
      if (!e.detail || (!moved && !e.ctrlKey)) selectSlot(index)
    }
    button.onpointerdown = e => {
      if (drag || !e.isPrimary || e.button !== 0 || e.ctrlKey) return
      moved = false
      if (slots[index] === undefined || locked(slots[index])) return
      button.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, from: index, x: e.clientX, y: e.clientY, icon: button.lastElementChild! }
    }
    button.oncontextmenu = () => {
      const tool = slots[index]
      if (tool === undefined || bar.inert) return
      if (drag) moved = true
      cancel()
      inspect(tool)
    }
  })
  info.onclick = () => {
    const tool = activeTool()
    if (tool !== undefined && !bar.inert) inspect(tool)
  }
  toggle.onclick = () => {
    if (bar.inert) return
    stop()
    picker.showModal()
    void showPicker()
  }

  function locked(tool: Tool | undefined) {
    if (tool === 'eraser') return !eraserUnlocked
    return !switching && tool !== undefined && tool !== lastUnit
  }

  function updateLocks() {
    buttons.forEach((button, index) => button.disabled = locked(slots[index]))
    pickerButtons?.forEach((button, kind) => button.disabled = locked(kind))
  }

  function manualSelection() {
    const tool = activeTool()
    if (tool !== undefined && tool !== 'eraser' && lastUnit !== undefined && tool !== lastUnit) onSwitch()
    applySelection()
  }

  function selectSlot(index: number) {
    if (bar.inert || locked(slots[index])) return
    recruit = overflow = undefined
    selected = index
    manualSelection()
  }

  function activeTool(): Tool | undefined {
    return recruit?.kind ?? overflow ?? slots[selected]
  }

  function describe(tool: Tool) {
    return tool === 'eraser' ? eraser : recruitDescription(race, tool, recruitJob(race, tool))
  }

  function readiness(tool: Tool): string {
    if (tool === 'eraser' || !unitFor(race, tool).spawnCooldownTicks) return ''
    const seconds = secondsLeft((frame?.spawnReadyAt?.[tool] ?? 0) - (frame?.tick ?? 0))
    return seconds ? `${seconds}s` : 'Ready'
  }

  function updateButton(button: HTMLButtonElement, tool: Tool, shortcut: string) {
    const status = readiness(tool)
    if (button.dataset.readiness === status) return
    button.dataset.readiness = status
    const cooling = status.endsWith('s')
    button.classList.toggle('cooling', cooling)
    button.querySelector('small')!.textContent = button.dataset.slot && !cooling ? '' : status
    const { name, effect } = describe(tool)
    const label = cooling ? `${status} to ready` : status
    button.ariaLabel = [name, label].filter(Boolean).join(' · ')
    button.title = [name + shortcut, label, effect, button.dataset.slot && 'Drag icon to reassign.'].filter(Boolean).join(' · ')
  }

  function update(next: GameSnapshot | undefined) {
    frame = next
    if (next && bar.inert) bar.inert = false
    slots.forEach((tool, i) => {
      if (tool !== undefined) updateButton(buttons[i], tool, ` (${digits[i]})`)
    })
    const tool = activeTool()
    if (picker.open) {
      pickerButtons?.forEach((button, kind) => {
        updateButton(button, kind, '')
        button.ariaPressed = String(kind === tool)
      })
    }
    const label = tool === undefined ? 'Empty slot' : [describe(tool).name, readiness(tool)].filter(Boolean).join(' · ')
    if (summary.textContent !== label) summary.textContent = label
  }

  function applySelection() {
    const tool = activeTool()
    if (tool !== undefined && tool !== 'eraser') lastUnit = tool
    updateLocks()
    info.hidden = tool === undefined
    if (tool !== undefined) info.ariaLabel = `Inspect ${describe(tool).name}`
    const index = tool === undefined ? selected : slots.indexOf(tool)
    buttons.forEach((button, i) => button.ariaPressed = String(i === index))
    update(frame)
    select(tool)
  }

  function render() {
    buttons.forEach((button, i) => {
      const tool = slots[i]
      const digit = digits[i]
      button.innerHTML = `<kbd aria-hidden="true">${digit}</kbd><small aria-hidden="true"></small>`
      button.classList.toggle('empty', tool === undefined)
      button.classList.remove('cooling')
      delete button.dataset.readiness
      button.ariaKeyShortcuts = digit
      if (tool === undefined) {
        delete button.dataset.tool
        button.ariaLabel = `Empty slot ${digit}`
        button.title = `Empty slot (${digit}) · Drop a tool here`
        return
      }
      button.dataset.tool = String(tool)
      if (tool === 'eraser') button.insertAdjacentHTML('beforeend', eraserIcon)
      else button.append(portrait(portraits, tool))
    })
    applySelection()
  }

  async function showPicker() {
    if (!pickerButtons) {
      pickerStatus.textContent = 'Loading army…'
      try {
        const { renderArmy } = await armyPicker()
        if (!picker.open || pickerButtons) return
        pickerButtons = renderArmy(list, available, tool => ({
          name: unitFor(race, tool).name, icon: portrait(portraits, tool),
        }), chooseRecruit, inspect)
        updateLocks()
        pickerStatus.textContent = ''
      } catch (reason) {
        if (picker.open) pickerStatus.textContent = reason instanceof Error ? reason.message : String(reason)
        return
      }
    }
    update(frame)
    const active = activeTool()
    if (active !== undefined && active !== 'eraser') pickerButtons.get(active)?.scrollIntoView({ block: 'nearest' })
  }

  function chooseRecruit(tool: UnitSlot) {
    if (locked(tool)) return
    const index = slots.indexOf(tool)
    if (index >= 0) selectSlot(index)
    else {
      recruit = undefined
      overflow = tool
      manualSelection()
    }
    picker.close()
  }

  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    if (!moved && Math.hypot(dx, dy) < 5) return
    moved = true
    buttons[drag.from].classList.add('dragging')
    drag.icon.setAttribute('style', `transform:translate(${dx}px,${dy}px)`)
    target?.classList.remove('drop')
    const hit = document.elementFromPoint(e.clientX, e.clientY)
    target = buttons.find(button => button === hit)
    target?.classList.add('drop')
  }

  function cancel() {
    if (!drag) return
    const { id, from, icon } = drag
    drag = undefined
    const button = buttons[from]
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id)
    button.classList.remove('dragging')
    icon.removeAttribute('style')
    target?.classList.remove('drop')
    target = undefined
  }

  bar.onpointermove = move
  bar.onpointerup = e => {
    if (!drag || drag.id !== e.pointerId) return
    move(e)
    const from = drag.from
    const to = target && buttons.indexOf(target)
    cancel()
    if (to === undefined || from === to || locked(slots[from])) return
    const displaced = slots[to]
    slots[to] = slots[from]
    slots[from] = displaced
    if (selected === from) selected = to
    else if (selected === to && displaced !== undefined) selected = from
    render()
  }
  bar.onlostpointercapture = bar.onpointercancel = e => {
    if (drag?.id === e.pointerId) cancel()
  }
  window.addEventListener('blur', cancel)

  function show(faction: Race, roster: Roster, site: number, icons: Portraits, jobs: typeof unitJob | undefined) {
    if (!jobs && roster.some(kind => kind !== unitCatalogs[faction].opening.starter)) throw new Error('Recruit descriptions must load before showing the roster.')
    cancel()
    bar.inert = true
    if (race !== faction && race !== undefined) {
      // The faction can change before the first purchase. Keep the starter's slot assignment.
      const old = unitCatalogs[race].opening.starter
      const next = unitCatalogs[faction].opening.starter
      const index = slots.indexOf(old)
      if (index >= 0) slots[index] = next
      if (overflow === old) overflow = next
      if (lastUnit === old) lastUnit = next
      available = available.map(slot => slot === old ? next : slot)
    }
    if (recruit?.site !== site) recruit = undefined
    for (const kind of roster) {
      if (available.includes(kind)) continue
      const index = slots.indexOf(undefined)
      if (index >= 0) slots[index] = kind
      if (kind !== unitCatalogs[faction].opening.starter) recruit = { kind, site }
    }
    portraits = icons
    race = faction
    recruitJob = jobs ?? workerJob
    available = roster
    frame = undefined
    pickerButtons = undefined
    list.replaceChildren()
    bar.hidden = false
    render()
  }

  return {
    show, update,
    allowTools(access: { switch: boolean, erase: boolean }) {
      switching = access.switch
      eraserUnlocked = access.erase
      if (!eraserUnlocked && activeTool() === 'eraser' && lastUnit !== undefined) {
        const index = slots.indexOf(lastUnit)
        if (index >= 0) selected = index
        else overflow = lastUnit
        applySelection()
      } else updateLocks()
    },
    activate(digit: string) { selectSlot(digits.indexOf(digit)) },
    get picking() { return picker.open },
    openPicker() { toggle.click() },
    hide() {
      cancel()
      picker.close()
      bar.inert = true
      bar.hidden = true
    },
  }
}
