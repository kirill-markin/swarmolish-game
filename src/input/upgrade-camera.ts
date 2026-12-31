import { isMac, trackpadScroll } from './wheel.ts'
import './upgrade-camera.css'

type Point = { x: number, y: number }

function center(element: Element): Point {
  const box = element.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

export function bindUpgradeCamera(viewport: HTMLElement, tree: HTMLElement, callout: {
  position: () => void
  dismiss: () => void
}) {
  const dialog = viewport.closest('dialog')!
  const plane = document.createElement('div')
  plane.className = 'tree-plane'
  viewport.append(plane)
  plane.append(tree)

  const controls = document.createElement('div')
  controls.className = 'tree-camera'
  controls.innerHTML = `
    <button class="panel" aria-label="Zoom in" title="Zoom in">+</button>
    <button class="panel" aria-label="Zoom out" title="Zoom out">−</button>
    <button class="panel" aria-label="Recenter tree" title="Recenter tree">
      <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M9 0h2v3h6v6h3v2h-3v6h-6v3H9v-3H3v-6H0V9h3V3h6zM5 5v10h10V5zM8 8h4v4H8z"/></svg>
    </button>`
  viewport.after(controls)
  const [closer, out, home] = controls.querySelectorAll('button')

  let labels: HTMLElement[] = []
  let scale = 1
  let fit = 1
  let frame = 0
  function notify() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      callout.position()
    })
  }
  viewport.addEventListener('scroll', notify)

  function setScale(value: number) {
    scale = Math.max(fit, Math.min(2, value))
    const { offsetWidth, offsetHeight } = tree
    // Scale the artwork together and give native scrolling its exact visible bounds.
    plane.style.width = offsetWidth * scale + 'px'
    plane.style.height = offsetHeight * scale + 'px'
    tree.style.transform = `scale(${scale})`
    const size = Math.min(viewport.clientWidth, viewport.clientHeight)
    const font = Math.min(310, Math.max(12, Math.min(23, size * .032)) / scale) + 'px'
    for (const label of labels) label.style.fontSize = font
    tree.classList.toggle('distant', scale < .19)
    tree.classList.toggle('overview', scale < .5)
    tree.classList.toggle('detailed', scale >= .82)
    notify()
    out.disabled = scale === fit
    closer.disabled = scale === 2
  }

  function focus(target: Element, value: number) {
    setScale(value)
    const from = center(target)
    const to = center(viewport)
    viewport.scrollBy(from.x - to.x, from.y - to.y)
  }

  function open(target: HTMLElement) {
    labels = [...tree.querySelectorAll<HTMLElement>('.rim-label')]
    const inset = parseFloat(getComputedStyle(viewport).paddingRight)
    fit = Math.min((viewport.clientWidth - 2 * inset) / tree.offsetWidth, viewport.clientHeight / tree.offsetHeight)
    focus(target, target.hasAttribute('data-guide') ? .68 : fit)
  }

  function branch(target: HTMLElement) {
    focus(target, Math.max(.24, Math.min(viewport.clientWidth, viewport.clientHeight) / 2170))
  }

  function inspect(target: HTMLElement) {
    focus(target, Math.max(scale, target.closest('.training') ? 1 : .68))
  }

  function zoom(factor: number, from: Point, to: Point) {
    const before = plane.getBoundingClientRect()
    const previous = scale
    setScale(scale * factor)
    const after = plane.getBoundingClientRect()
    viewport.scrollBy(
      after.left + (from.x - before.left) * scale / previous - to.x,
      after.top + (from.y - before.top) * scale / previous - to.y,
    )
  }

  function zoomCenter(factor: number) {
    const anchor = center(viewport)
    zoom(factor, anchor, anchor)
  }
  out.onclick = () => zoomCenter(1 / 1.3)
  home.onclick = () => {
    callout.dismiss()
    open(tree.querySelector('.player-seal')!)
  }
  closer.onclick = () => zoomCenter(1.3)
  viewport.addEventListener('wheel', e => {
    e.preventDefault()
    if (isMac && trackpadScroll(e)) return viewport.scrollBy(e.deltaX, e.deltaY)
    const delta = e.deltaY * (e.deltaMode === 0 ? 1 : 16)
    const anchor = { x: e.clientX, y: e.clientY }
    zoom(Math.exp(-delta * (e.ctrlKey ? .009 : .0016)), anchor, anchor)
  }, { passive: false })

  const pointers = new Map<number, Point>()
  let dragged = false
  function gesture() {
    const [a, b] = pointers.values()
    return {
      anchor: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    }
  }
  viewport.onpointerdown = e => {
    if ((e.button !== 0 && e.button !== 1) || pointers.size === 2) return
    dragged = pointers.size > 0
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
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
    const next = { x: e.clientX, y: e.clientY }
    if (pointers.size === 2) {
      const before = gesture()
      pointers.set(e.pointerId, next)
      const after = gesture()
      zoom(after.span / before.span, before.anchor, after.anchor)
      return
    }
    const dx = start.x - next.x, dy = start.y - next.y
    if (!dragged && Math.hypot(dx, dy) < 5) return
    dragged = true
    viewport.setPointerCapture(e.pointerId)
    viewport.classList.add('dragging')
    pointers.set(e.pointerId, next)
    viewport.scrollBy(dx, dy)
  }
  viewport.onpointercancel = viewport.onpointerup = e => {
    pointers.delete(e.pointerId)
    if (!pointers.size) viewport.classList.remove('dragging')
  }
  viewport.addEventListener('click', e => {
    if (dragged && e.detail) e.stopPropagation()
  }, true)
  function clear() {
    pointers.clear()
    viewport.classList.remove('dragging')
  }
  dialog.addEventListener('close', () => {
    labels = []
    clear()
  })
  window.addEventListener('blur', clear)

  new ResizeObserver(() => {
    if (dialog.open) open(tree.querySelector<HTMLElement>('[data-guide]') ?? tree.querySelector('.player-seal')!)
  }).observe(viewport)
  return { open, branch, inspect }
}
