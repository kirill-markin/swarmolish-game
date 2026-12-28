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
  const keys = new Set<string>()
  const panel = surface.parentElement!
  const paused = () => panel.hidden || document.querySelector('dialog[open]') !== null
  const homeZoom = () => Math.min(2.15, Math.max(1, innerWidth / 356))
  let view: AtlasView = { ...center, zoom: homeZoom() }
  let target = view.zoom, anchor = center
  let vx = 0, vy = 0
  let frame = 0, last = 0
  function schedule() {
    if (!frame) frame = requestAnimationFrame(tick)
  }
  function tick(time: number) {
    frame = 0
    if (paused()) {
      clear()
      if (!panel.hidden) draw(view)
      return
    }
    const dt = last ? Math.min((time - last) / 1000, .04) : 1 / 60
    const down = (arrow: string, key: string) => Number(keys.has(arrow) || keys.has(key))
    const dx = down('ArrowRight', 'KeyD') - down('ArrowLeft', 'KeyA')
    const dy = down('ArrowDown', 'KeyS') - down('ArrowUp', 'KeyW')
    const speed = 610 / Math.max(1, Math.hypot(dx, dy))
    const ease = 1 - Math.exp(-17 * dt)
    vx += (dx * speed - vx) * ease
    vy += (dy * speed - vy) * ease
    if (Math.abs(vx) < .5) vx = 0
    if (Math.abs(vy) < .5) vy = 0
    const zoom = Math.abs(target - view.zoom) < .001 ? target : view.zoom + (target - view.zoom) * ease
    if (zoom !== view.zoom) view = zoomAt(view, anchor, anchor, zoom / view.zoom)
    view = { x: view.x + vx * dt / zoom, y: view.y + vy * dt / zoom, zoom }
    draw(view)
    last = vx || vy || zoom !== target ? time : 0
    if (last) schedule()
  }
  function clearMotion() {
    keys.clear()
    vx = vy = last = 0
    target = view.zoom
  }
  function zoom(factor: number, point: Point) {
    if (paused()) return
    target = Math.min(5, Math.max(1, target * factor))
    anchor = point
    schedule()
  }
  const pointer = (e: MouseEvent) => ({ x: e.clientX - innerWidth / 2, y: e.clientY - innerHeight / 2 })
  surface.addEventListener('wheel', e => {
    e.preventDefault()
    const delta = e.deltaY * (e.deltaMode === 0 ? 1 : 16)
    zoom(Math.exp(-delta * (e.ctrlKey ? .009 : .0016)), pointer(e))
  }, { passive: false })

  const touches = new Map<number, { point: Point, capture: Element }>()
  let dragged = false
  function gesture() {
    const [first, second] = touches.values()
    const a = first.point, b = second?.point
    return b ? {
      anchor: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    } : { anchor: a, span: 1 }
  }
  surface.onpointerdown = e => {
    if (paused() || (e.button !== 0 && e.button !== 1)) return
    clearMotion()
    dragged = touches.size > 0
    // Capture on the pressed button so a stationary tap still activates it.
    const capture = dragged ? surface : (e.target as Element).closest('button') ?? surface
    touches.set(e.pointerId, { point: pointer(e), capture })
    if (dragged) {
      for (const [id, touch] of touches) {
        surface.setPointerCapture(id)
        touch.capture = surface
      }
    } else {
      capture.setPointerCapture(e.pointerId)
    }
  }
  surface.onpointermove = e => {
    if (paused()) return clear()
    const touch = touches.get(e.pointerId)
    if (!touch) return
    const p = pointer(e)
    if (!dragged && Math.hypot(touch.point.x - p.x, touch.point.y - p.y) < 5) return
    dragged = true
    if (!surface.hasPointerCapture(e.pointerId)) surface.setPointerCapture(e.pointerId)
    touch.capture = surface
    surface.classList.add('dragging')
    const before = gesture()
    touch.point = p
    const after = gesture()
    view = zoomAt(view, before.anchor, after.anchor, after.span / before.span)
    target = view.zoom
    schedule()
  }
  surface.onpointerup = surface.onpointercancel = e => {
    touches.delete(e.pointerId)
    if (!touches.size) surface.classList.remove('dragging')
  }
  surface.addEventListener('click', e => {
    if (paused() || (dragged && e.detail)) e.stopPropagation()
  }, true)

  function clear() {
    clearMotion()
    if (touches.size) dragged = true
    for (const [id, { capture }] of touches) {
      if (capture.hasPointerCapture(id)) capture.releasePointerCapture(id)
    }
    touches.clear()
    surface.classList.remove('dragging')
  }
  window.addEventListener('blur', clear)
  new MutationObserver(() => {
    if (paused()) clear()
  }).observe(document.body, { subtree: true, attributeFilter: ['open'] })
  function frameOn({ x, y }: Point): AtlasView {
    return { x, y, zoom: Math.min(view.zoom, Math.max(1, innerWidth / 205), Math.max(1, innerHeight / 220)) }
  }
  function focus(point: Point) {
    clear()
    view = frameOn(point)
    target = view.zoom
    schedule()
  }
  function home() {
    if (paused()) return
    focus(center)
    target = view.zoom = homeZoom()
  }
  document.querySelector<HTMLButtonElement>('#home')!.onclick = home
  document.querySelector<HTMLButtonElement>('#closer')!.onclick = () => zoom(1.25, center)
  document.querySelector<HTMLButtonElement>('#farther')!.onclick = () => zoom(.8, center)
  window.addEventListener('keydown', e => {
    if (paused() || e.ctrlKey || e.metaKey || e.altKey) return
    const key = e.code
    if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(key)) {
      if (!e.repeat) keys.add(key)
      schedule()
    } else if (key === 'Home') home()
    else if (key === 'Equal' || key === 'NumpadAdd') zoom(1.25, center)
    else if (key === 'Minus' || key === 'NumpadSubtract') zoom(.8, center)
    else return
    e.preventDefault()
  })
  window.addEventListener('keyup', e => keys.delete(e.code))
  window.addEventListener('resize', schedule)
  return { focus, frameOn }
}
