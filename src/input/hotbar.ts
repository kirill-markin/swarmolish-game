import type { Troop } from '../content/creatures.ts'
import type { Roster } from '../progression.ts'
import { portrait, portraits } from '../roster.ts'
import type { Tool } from '../world.ts'

const digits = '1234567890'
const eraser = { id: 'eraser', name: 'Eraser', effect: 'Drag to remove your troops.' }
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

export function bindHotbar(sheet: HTMLCanvasElement, select: (tool: Tool | undefined) => void) {
  const bar = document.querySelector<HTMLElement>('#brushes')!
  const slots = new Array<Troop | 'eraser' | undefined>(digits.length).fill(undefined)
  slots[0] = 'eraser'
  let selected = 1
  let recruit: { kind: Troop, site: number } | undefined
  let drag: { id: number, from: number, x: number, y: number, icon: Element } | undefined
  let target: HTMLButtonElement | undefined
  let moved = false

  const buttons = Array.from(digits, (digit, index) => {
    const button = document.createElement('button')
    button.className = 'panel'
    button.dataset.slot = digit
    button.onclick = e => {
      if (!e.detail || !moved) selectSlot(index)
    }
    button.onpointerdown = e => {
      if (drag || !e.isPrimary || e.button !== 0) return
      moved = false
      if (slots[index] === undefined) return
      button.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, from: index, x: e.clientX, y: e.clientY, icon: button.lastElementChild! }
    }
    return button
  })
  bar.replaceChildren(...buttons)

  function selectSlot(index: number) {
    recruit = undefined
    selected = index
    applySelection()
  }

  function applySelection() {
    const active = recruit ? slots.indexOf(recruit.kind) : selected
    buttons.forEach((button, i) => button.ariaPressed = String(i === active))
    if (bar.contains(document.activeElement)) buttons[active].focus({ preventScroll: true })
    select(slots[active])
  }

  function render() {
    buttons.forEach((button, i) => {
      const tool = slots[i]
      const digit = digits[i]
      button.innerHTML = `<kbd aria-hidden="true">${digit}</kbd>`
      button.classList.toggle('empty', tool === undefined)
      button.ariaKeyShortcuts = digit
      if (tool === undefined) {
        button.removeAttribute('id')
        button.ariaLabel = `Empty slot ${digit}`
        button.title = `Empty slot (${digit}) · Drop a tool here`
        return
      }
      const { id, name, effect } = tool === 'eraser' ? eraser : portraits[tool]
      button.id = id
      button.ariaLabel = name
      button.title = `${name} (${digit}) · ${effect} Drag icon to reassign.`
      if (tool === 'eraser') button.insertAdjacentHTML('beforeend', eraserIcon)
      else button.append(portrait(sheet, tool))
    })
    applySelection()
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
    buttons[drag.from].classList.remove('dragging')
    drag.icon.removeAttribute('style')
    target?.classList.remove('drop')
    target = drag = undefined
  }

  bar.onpointermove = move
  bar.onpointerup = e => {
    if (!drag || drag.id !== e.pointerId) return
    move(e)
    const from = drag.from
    const to = target && buttons.indexOf(target)
    cancel()
    if (to === undefined || from === to) return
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

  function show(roster: Roster, site: number) {
    cancel()
    if (recruit?.site !== site) recruit = undefined
    roster.forEach((kind, i) => {
      if (slots.includes(kind)) return
      const preferred = i + 1
      const index = slots[preferred] === undefined ? preferred : slots.indexOf(undefined)
      slots[index] = kind
      if (i > 0) recruit = { kind, site }
    })
    bar.hidden = false
    render()
  }

  return {
    show,
    activate(digit: string) { selectSlot(digits.indexOf(digit)) },
    hide() {
      cancel()
      bar.hidden = true
    },
  }
}
