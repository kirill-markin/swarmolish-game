import type { Action } from './hotbar-layout.ts'

export function bindDrag(picker: HTMLDialogElement, buttons: HTMLButtonElement[], icon: (action: Action) => Element,
  drop: (action: Action, target: number | undefined) => void) {
  let drag: { id: number, x: number, y: number, button: HTMLButtonElement, action: Action, ghost?: Element } | undefined
  let target: HTMLButtonElement | undefined
  let moved = false

  function cancel() {
    if (!drag) return
    const { button, id, ghost } = drag
    drag = undefined
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id)
    ghost?.remove()
    button.classList.remove('dragging')
    target?.classList.remove('drop')
    target = undefined
  }

  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return
      moved = true
      drag.button.classList.add('dragging')
      drag.ghost = icon(drag.action)
      drag.ghost.id = 'drag-icon'
      const host = picker.open ? picker : document.body
      host.append(drag.ghost)
    }
    drag.ghost.setAttribute('style', `left:${e.clientX}px;top:${e.clientY}px`)
    target?.classList.remove('drop')
    const hit = document.elementFromPoint(e.clientX, e.clientY)
    target = buttons.find(button => button === hit)
    target?.classList.add('drop')
    return hit
  }

  function bind(button: HTMLButtonElement, getAction: () => Action | undefined, use: () => void, inspect: (action: Action) => void) {
    button.onclick = e => {
      if (!e.detail || (!moved && !e.ctrlKey)) use()
    }
    button.oncontextmenu = () => {
      const action = getAction()
      if (action === undefined) return
      if (drag) moved = true
      cancel()
      inspect(action)
    }
    button.onpointerdown = e => {
      if (drag || !e.isPrimary || e.button !== 0 || e.ctrlKey) return
      moved = false
      const action = getAction()
      if (action === undefined) return
      button.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, button, action }
    }
    button.onpointermove = move
    button.onpointerup = e => {
      if (!drag || drag.id !== e.pointerId) return
      const hit = move(e)
      const { action, button } = drag
      const to = target && buttons.indexOf(target)
      cancel()
      if (!hit) return
      if (to === undefined) {
        if (!button.dataset.slot || hit.closest('button, #brushes')) return
        if (picker.open && inside(picker, e)) return
      }
      drop(action, to)
    }
    button.onlostpointercapture = button.onpointercancel = e => {
      if (drag?.id === e.pointerId && e.target === button) cancel()
    }
  }

  window.addEventListener('blur', cancel)
  picker.addEventListener('close', cancel)
  return { bind, cancel }
}

function inside(element: Element, e: PointerEvent) {
  const box = element.getBoundingClientRect()
  return e.clientX >= box.left && e.clientX < box.right && e.clientY >= box.top && e.clientY < box.bottom
}
