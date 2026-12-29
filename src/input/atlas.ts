import { projection, type Point, type View } from '../world.ts'

export type AtlasView = Point & { zoom: number }
export type AtlasBounds = { left: number, top: number, right: number, bottom: number }

export const minAtlasZoom = 2 ** -12
export const maxAtlasZoom = 32
const atlasExtent = 2 ** 23
const clampZoom = (zoom: number) => Math.min(maxAtlasZoom, Math.max(minAtlasZoom, zoom))
const clampPosition = (value: number) => Math.max(-atlasExtent, Math.min(atlasExtent, value))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
// The viewport bounds are measured from the center of the screen.
export function fitAtlas(bounds: AtlasBounds, viewport: AtlasBounds, preferredZoom: number): AtlasView {
  const zoom = clampZoom(Math.min(preferredZoom,
    (viewport.right - viewport.left) / (bounds.right - bounds.left),
    (viewport.bottom - viewport.top) / (bounds.bottom - bounds.top)))
  return {
    x: (bounds.left + bounds.right - (viewport.left + viewport.right) / zoom) / 2,
    y: (bounds.top + bounds.bottom - (viewport.top + viewport.bottom) / zoom) / 2,
    zoom,
  }
}

export function atlasWindow(view: AtlasView, viewport: AtlasBounds): AtlasBounds {
  return {
    left: view.x + viewport.left / view.zoom,
    top: view.y + viewport.top / view.zoom,
    right: view.x + viewport.right / view.zoom,
    bottom: view.y + viewport.bottom / view.zoom,
  }
}

export function atlasOverlaps(a: AtlasBounds, b: AtlasBounds) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

export function zoomAt(view: AtlasView, from: Point, to: Point, factor: number): AtlasView {
  const zoom = clampZoom(view.zoom * factor)
  return {
    zoom,
    x: view.x + from.x / view.zoom - to.x / zoom,
    y: view.y + from.y / view.zoom - to.y / zoom,
  }
}

export function battleView(site: Point, { cx, cy, w, h }: View, width: number): AtlasView {
  return { x: site.x + w / 2 - cx, y: Math.round(site.y * projection) + h / 2 - cy, zoom: width / w }
}

export function reachesBattle(previous: AtlasView, next: AtlasView, battle: AtlasView, frame: View): boolean {
  // Opposite wheel deltas can leave the zoom one rounding error short of play scale.
  return next.zoom > previous.zoom && next.zoom >= battle.zoom - 1e-8
    && Math.abs(next.x - battle.x) < frame.w / 2 && Math.abs(next.y - battle.y) < frame.h / 2
}

export function bindAtlas(surface: HTMLElement, draw: (view: AtlasView) => void,
  onHome: () => void, zoomLimits: () => { min: number, max: number, bounds: AtlasBounds }) {
  const center = { x: 0, y: 0 }
  const keys = new Set<string>()
  const panel = surface.parentElement!
  const paused = () => panel.hidden || document.querySelector('dialog[open]') !== null
  const preferredZoom = () => Math.min(2.15, Math.max(1, innerWidth / 356))
  const limitZoom = (value: number) => {
    const limits = zoomLimits()
    return limits ? Math.max(limits.min, Math.min(limits.max, value)) : clampZoom(value)
  }
  let view: AtlasView = { ...center, zoom: preferredZoom() }
  let target = view.zoom, anchor = center
  let flight: { from: AtlasView, to: AtlasView, start: number, pullback: number, arrived?: () => void } | undefined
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
    if (flight) {
      const { from, to, start, pullback, arrived } = flight
      const progress = Math.min(1, Math.max(0, (time - start) / (arrived ? 180 : 530)))
      const t = progress * progress * (3 - 2 * progress)
      const zoom = limitZoom(Math.exp(mix(Math.log(from.zoom), Math.log(to.zoom), t) - 4 * t * (1 - t) * pullback))
      view = { x: mix(from.x, to.x, t), y: mix(from.y, to.y, t), zoom }
      if (progress === 1) {
        view = to
        flight = undefined
        if (arrived) return arrived()
      }
    } else {
      const gap = Math.log(target / view.zoom)
      const zoom = Math.abs(gap) < .002 ? target : view.zoom * Math.exp(gap * ease)
      if (zoom !== view.zoom) view = zoomAt(view, anchor, anchor, zoom / view.zoom)
      view = { x: clampPosition(view.x + vx * dt / zoom), y: clampPosition(view.y + vy * dt / zoom), zoom }
    }
    const area = zoomLimits().bounds
    if (area) {
      view = { x: Math.max(area.left, Math.min(area.right, view.x)), y: Math.max(area.top, Math.min(area.bottom, view.y)), zoom: view.zoom }
    }
    draw(view)
    last = flight || vx || vy || view.zoom !== target ? time : 0
    if (last) schedule()
  }
  function clearMotion() {
    keys.clear()
    vx = vy = last = 0
    target = view.zoom
    flight = undefined
  }
  function zoom(factor: number, point: Point) {
    if (paused() || (flight?.arrived && factor >= 1)) return
    if (flight) clearMotion()
    target = limitZoom(target * factor)
    anchor = point
    schedule()
  }
  const pointer = (e: MouseEvent) => ({ x: e.clientX - innerWidth / 2, y: e.clientY - innerHeight / 2 })
  function wheel(e: WheelEvent) {
    const delta = e.deltaY * (e.deltaMode === 0 ? 1 : 16)
    zoom(Math.exp(-delta * (e.ctrlKey ? .009 : .0016)), pointer(e))
  }
  surface.addEventListener('wheel', e => {
    e.preventDefault()
    wheel(e)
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
    const factor = after.span / before.span
    const zoom = limitZoom(view.zoom * factor)
    view = zoomAt(view, before.anchor, after.anchor, zoom / view.zoom)
    anchor = touches.size > 1 ? after.anchor : center
    target = view.zoom
    schedule()
  }
  surface.onpointerup = surface.onpointercancel = e => {
    touches.delete(e.pointerId)
    if (!touches.size) {
      surface.classList.remove('dragging')
    }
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
  function jump(next: AtlasView) {
    clear()
    view = next
    target = view.zoom
    anchor = center
    schedule()
  }
  function focus(point: Point) {
    jump({ ...point, zoom: view.zoom })
  }
  function home() {
    if (paused()) return
    onHome()
  }
  function fly(to: AtlasView, arrived?: () => void) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return arrived ? arrived() : jump(to)
    clear()
    const distance = Math.hypot(view.x - to.x, view.y - to.y)
    const visibleZoom = Math.min(innerWidth, innerHeight) / Math.max(1, distance)
    const pullback = Math.max(0, Math.log(Math.min(view.zoom, to.zoom) / visibleZoom))
    flight = { from: view, to, start: performance.now(), pullback, arrived }
    target = to.zoom
    schedule()
  }
  document.querySelector<HTMLButtonElement>('#home')!.onclick = home
  document.querySelector<HTMLButtonElement>('#closer')!.onclick = () => zoom(1.25, center)
  document.querySelector<HTMLButtonElement>('#farther')!.onclick = () => zoom(.8, center)
  window.addEventListener('keydown', e => {
    if (paused() || e.ctrlKey || e.metaKey || e.altKey) return
    const key = e.code
    if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(key)) {
      if (flight) clearMotion()
      anchor = center
      if (!e.repeat) keys.add(key)
      schedule()
    } else if (key === 'Home') {
      if (!e.repeat) home()
    }
    else if (key === 'Equal' || key === 'NumpadAdd') zoom(1.25, center)
    else if (key === 'Minus' || key === 'NumpadSubtract') zoom(.8, center)
    else return
    e.preventDefault()
  })
  window.addEventListener('keyup', e => keys.delete(e.code))
  window.addEventListener('resize', schedule)
  return { focus, jump, fly, wheel, zoom, flying: () => flight !== undefined }
}
