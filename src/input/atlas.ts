import type { Point } from '../world.ts'

export type AtlasView = Point & { zoom: number }

export function zoomAt(view: AtlasView, from: Point, to: Point, factor: number): AtlasView {
  const zoom = Math.max(1, Math.min(5, view.zoom * factor))
  return {
    zoom,
    x: view.x + from.x / view.zoom - to.x / zoom,
    y: view.y + from.y / view.zoom - to.y / zoom,
  }
}

export function bindAtlas(surface: HTMLElement, draw: (view: AtlasView) => void) {
  const center = { x: 0, y: 0 }
  let view: AtlasView
  let frame = 0
  function move(next: AtlasView) {
    view = next
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0
      draw(view)
    })
  }
  const pointer = (e: MouseEvent) => ({ x: e.clientX - innerWidth / 2, y: e.clientY - innerHeight / 2 })
  surface.addEventListener('wheel', e => {
    e.preventDefault()
    const delta = e.deltaY * (e.deltaMode === 0 ? 1 : 16)
    move(zoomAt(view, pointer(e), pointer(e), Math.exp(-delta * (e.ctrlKey ? .009 : .0016))))
  }, { passive: false })

  const touches = new Map<number, Point>()
  let dragged = false
  function gesture() {
    const [a, b] = touches.values()
    return b ? {
      anchor: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    } : { anchor: a, span: 1 }
  }
  surface.onpointerdown = e => {
    if (e.button !== 0 && e.button !== 1) return
    dragged = touches.size > 0
    touches.set(e.pointerId, pointer(e))
    // Capture on the pressed button so a stationary tap still activates it.
    const button = (e.target as Element).closest('button')
    if (dragged) {
      for (const id of touches.keys()) surface.setPointerCapture(id)
    } else {
      (button ?? surface).setPointerCapture(e.pointerId)
    }
  }
  surface.onpointermove = e => {
    const start = touches.get(e.pointerId)
    if (!start) return
    const p = pointer(e)
    if (!dragged && Math.hypot(start.x - p.x, start.y - p.y) < 5) return
    dragged = true
    if (!surface.hasPointerCapture(e.pointerId)) surface.setPointerCapture(e.pointerId)
    surface.classList.add('dragging')
    const before = gesture()
    touches.set(e.pointerId, p)
    const after = gesture()
    move(zoomAt(view, before.anchor, after.anchor, after.span / before.span))
  }
  surface.onpointerup = surface.onpointercancel = e => {
    touches.delete(e.pointerId)
    if (!touches.size) surface.classList.remove('dragging')
  }
  surface.addEventListener('click', e => {
    if (dragged && e.detail) e.stopPropagation()
  }, true)

  function clear() {
    touches.clear()
    surface.classList.remove('dragging')
  }
  window.addEventListener('blur', clear)
  const home = () => move({ ...center, zoom: Math.min(2.15, Math.max(1, innerWidth / 356)) })
  const zoom = (factor: number) => move(zoomAt(view, center, center, factor))
  document.querySelector<HTMLButtonElement>('#home')!.onclick = home
  document.querySelector<HTMLButtonElement>('#closer')!.onclick = () => zoom(1.25)
  document.querySelector<HTMLButtonElement>('#farther')!.onclick = () => zoom(.8)
  surface.parentElement!.onkeydown = e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const key = e.code
    const dx = Number(['ArrowRight', 'KeyD'].includes(key)) - Number(['ArrowLeft', 'KeyA'].includes(key))
    const dy = Number(['ArrowDown', 'KeyS'].includes(key)) - Number(['ArrowUp', 'KeyW'].includes(key))
    if (dx || dy) move({ ...view, x: view.x + dx * 54 / view.zoom, y: view.y + dy * 54 / view.zoom })
    else if (key === 'Home') home()
    else if (key === 'Equal' || key === 'NumpadAdd') zoom(1.25)
    else if (key === 'Minus' || key === 'NumpadSubtract') zoom(.8)
    else return
    e.preventDefault()
  }
  window.addEventListener('resize', () => {
    if (surface.isConnected && !surface.parentElement!.hidden) move(view)
  })
  return (focus: Point) => {
    clear()
    if (!view) home()
    move({ x: focus.x, y: focus.y, zoom: view.zoom })
  }
}
