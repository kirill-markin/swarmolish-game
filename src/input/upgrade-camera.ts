import * as text from '../locale/en/upgrades.ts'
import type { Point } from '../world.ts'
import { isPanKey, panFrame } from './camera-pan.ts'
import { projectUpgrades } from './upgrade-projection.ts'
import { fitTree, maxTreeScale, moveTree, zoomTree, type TreeFrame, type TreeView } from './upgrade-view.ts'
import { isMac, trackpadScroll } from './wheel.ts'
import './upgrade-camera.css'

export function bindUpgradeCamera(viewport: HTMLElement, tree: HTMLElement, callout: {
  position: () => void
  dismiss: () => void
}) {
  const dialog = viewport.closest('dialog')!
  const panel = viewport.closest<HTMLElement>('[role=tabpanel]')!
  const controls = document.createElement('div')
  controls.className = 'tree-camera'
  controls.innerHTML = `
    <button class="panel" aria-label="${text.zoomIn}" data-tooltip="${text.zoomIn}">+</button>
    <button class="panel" aria-label="${text.zoomOut}" data-tooltip="${text.zoomOut}">−</button>
    <button class="panel" aria-label="${text.recenter}" data-tooltip="${text.recenter}">
      <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M9 0h2v3h6v6h3v2h-3v6h-6v3H9v-3H3v-6H0V9h3V3h6zM5 5v10h10V5zM8 8h4v4H8z"/></svg>
    </button>`
  viewport.after(controls)
  const [closer, out, home] = controls.querySelectorAll('button')

  let frame: TreeFrame
  let view: TreeView
  let project: ReturnType<typeof projectUpgrades> | undefined
  let pending = 0
  let pinch: ReturnType<typeof gesture> | undefined
  const keys = new Set<string>()
  let velocity = { x: 0, y: 0 }
  let last = 0
  let painted: TreeView | undefined

  function paint() {
    cancelAnimationFrame(pending)
    pending = 0
    if (!project || !dialog.open || panel.hidden) return
    applyPinch()
    if (view === painted) return
    painted = view
    project(frame, view)
    out.disabled = view.scale === fitTree(frame).scale
    closer.disabled = view.scale === maxTreeScale
    callout.position()
    viewport.dispatchEvent(new Event('upgrade-view', { bubbles: true }))
  }

  function schedule() {
    if (!pending) pending = requestAnimationFrame(tick)
  }

  function tick(time: number) {
    if (keys.size || last) {
      const { dt, velocity: next } = panFrame(keys, velocity, 0, 0, time, last)
      velocity = next
      last = velocity.x || velocity.y ? time : 0
      pan(-velocity.x * dt, -velocity.y * dt)
    }
    paint()
    if (last && dialog.open && !panel.hidden) schedule()
  }

  function stopKeys() {
    keys.clear()
    velocity = { x: 0, y: 0 }
    last = 0
  }

  window.addEventListener('keydown', e => {
    if (!project || !dialog.open || panel.hidden || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !isPanKey(e.code)) return
    if (e.target instanceof HTMLInputElement || document.querySelector('dialog[open]:not(#journal)')) return
    e.preventDefault()
    if (e.repeat) return
    keys.add(e.code)
    schedule()
  })
  window.addEventListener('keyup', e => {
    if (keys.delete(e.code) && keys.size) schedule()
  })
  document.addEventListener('focusin', e => {
    if (dialog.open && e.target instanceof Element && !dialog.contains(e.target)) stopKeys()
  })

  function overview() {
    clear()
    frame = { width: tree.clientWidth, height: tree.clientHeight, inset: parseFloat(getComputedStyle(viewport).paddingRight) }
    view = fitTree(frame)
    paint()
  }

  function open() {
    project = projectUpgrades(tree)
    overview()
  }

  function focus({ x, y }: Point, scale: number) {
    stopKeys()
    view = moveTree(frame, { scale, x: frame.width / 2 - x * scale, y: frame.height / 2 - y * scale })
    paint()
  }

  function branch(target: Point) {
    focus(target, Math.max(.24, Math.min(frame.width, frame.height) / 2170))
  }

  function inspect(button: HTMLElement) {
    const tile = button.closest<HTMLElement>('.upgrade-tile')!
    focus({ x: Number(tile.dataset.x), y: Number(tile.dataset.y) }, Math.max(view.scale, tile.matches('.training') ? 1 : .68))
  }

  tree.addEventListener('focusin', event => {
    const button = event.target as HTMLElement
    if (!button.matches(':focus-visible')) return
    const tile = button.closest<HTMLElement>('.upgrade-tile, .rim-label')!
    const point = { x: Number(tile.dataset.x), y: Number(tile.dataset.y) }
    const x = view.x + point.x * view.scale, y = view.y + point.y * view.scale
    if (x < frame.inset || x > frame.width - frame.inset || y < 0 || y > frame.height) focus(point, view.scale)
  })

  function local(point: Point, box: DOMRect) {
    return { x: point.x - box.left, y: point.y - box.top }
  }

  function pan(dx: number, dy: number) {
    const next = moveTree(frame, { ...view, x: view.x + dx, y: view.y + dy })
    if (next.x === view.x && next.y === view.y) return
    view = next
    schedule()
  }

  function zoomCenter(factor: number) {
    const anchor = { x: frame.width / 2, y: frame.height / 2 }
    view = zoomTree(frame, view, factor, anchor, anchor)
    schedule()
  }
  out.onclick = () => zoomCenter(1 / 1.3)
  home.onclick = () => {
    callout.dismiss()
    overview()
  }
  closer.onclick = () => zoomCenter(1.3)
  viewport.addEventListener('wheel', e => {
    e.preventDefault()
    if (isMac && trackpadScroll(e)) return pan(-e.deltaX, -e.deltaY)
    const delta = e.deltaY * (e.deltaMode === 0 ? 1 : 16)
    const anchor = local(e, tree.getBoundingClientRect())
    view = zoomTree(frame, view, Math.exp(-delta * (e.ctrlKey ? .009 : .0016)), anchor, anchor)
    schedule()
  }, { passive: false })

  const pointers = new Map<number, Point>()
  let dragged = false
  let bounds: DOMRect
  function gesture() {
    const [a, b] = pointers.values()
    return {
      anchor: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    }
  }
  function applyPinch() {
    if (!pinch) return
    const next = gesture()
    view = zoomTree(frame, view, next.span / pinch.span, pinch.anchor, next.anchor)
    pinch = undefined
  }

  viewport.onpointerdown = e => {
    if ((e.button !== 0 && e.button !== 1) || pointers.size === 2) return
    dragged = pointers.size > 0
    if (!dragged) bounds = tree.getBoundingClientRect()
    pointers.set(e.pointerId, local(e, bounds))
    // Preserve button activation until the press becomes a drag or pinch.
    if (dragged) {
      for (const id of pointers.keys()) viewport.setPointerCapture(id)
    } else {
      const capture = (e.target as Element).closest('button') ?? viewport
      capture.setPointerCapture(e.pointerId)
    }
  }
  viewport.onpointermove = e => {
    const start = pointers.get(e.pointerId)
    if (!start) return
    const next = local(e, bounds)
    if (pointers.size === 2) {
      pinch ??= gesture()
      pointers.set(e.pointerId, next)
      schedule()
      return
    }
    const dx = next.x - start.x, dy = next.y - start.y
    if (!dragged && Math.hypot(dx, dy) < 5) return
    dragged = true
    viewport.setPointerCapture(e.pointerId)
    viewport.classList.add('dragging')
    pointers.set(e.pointerId, next)
    pan(dx, dy)
  }
  viewport.onlostpointercapture = viewport.onpointercancel = viewport.onpointerup = e => {
    if (e.type === 'lostpointercapture' && e.target !== viewport) return
    applyPinch()
    pointers.delete(e.pointerId)
    if (!pointers.size) viewport.classList.remove('dragging')
  }
  viewport.addEventListener('click', e => {
    if (dragged && e.detail) e.stopPropagation()
  }, true)
  function clear() {
    stopKeys()
    pinch = undefined
    pointers.clear()
    viewport.classList.remove('dragging')
  }
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    cancelAnimationFrame(pending)
    pending = 0
    project = undefined
    clear()
  })
  window.addEventListener('blur', clear)

  new ResizeObserver(() => {
    if (!project || !dialog.open) return
    if (panel.hidden) {
      clear()
      callout.dismiss()
    } else if (tree.clientWidth !== frame.width || tree.clientHeight !== frame.height) overview()
  }).observe(viewport)
  return { open, branch, inspect }
}
