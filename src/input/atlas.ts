import type { Point } from '../world.ts'

export type AtlasView = Point & { zoom: number }
export type AtlasBounds = { left: number, top: number, right: number, bottom: number }

export const minAtlasZoom = 2 ** -12
export const maxAtlasZoom = 32
export const previewRevealZoom = 4.5
export const previewFullZoom = 9
export const previewSwitchZoom = 7
const atlasPreviewStop = 4.1
const atlasExtent = 2 ** 23
const clampZoom = (zoom: number) => Math.min(maxAtlasZoom, Math.max(minAtlasZoom, zoom))
const clampPosition = (value: number) => Math.max(-atlasExtent, Math.min(atlasExtent, value))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const detailStart = Math.log(4)
const detailEnd = Math.log(13)
const detailTravel = 1.65

// Add travel in log space so wheel and pinch inputs need more movement around the preview.
function zoomTravel(logZoom: number) {
  const t = Math.max(0, Math.min(1, (logZoom - detailStart) / (detailEnd - detailStart)))
  return logZoom + detailTravel * t * t * (3 - 2 * t)
}

export function zoomTowardSettlement(current: number, target: number, factor: number) {
  const travel = zoomTravel(Math.log(target)) + Math.log(factor)
  let logZoom = travel
  if (travel >= detailEnd + detailTravel) logZoom -= detailTravel
  else if (travel > detailStart) {
    let low = detailStart, high = detailEnd
    for (let i = 0; i < 20; i++) {
      const mid = (low + high) / 2
      if (zoomTravel(mid) < travel) low = mid
      else high = mid
    }
    logZoom = (low + high) / 2
  }
  const zoom = clampZoom(Math.exp(logZoom))
  // Discard excess momentum until the local view has had time to come into frame.
  return factor > 1 && current < previewFullZoom * .92 ? Math.min(previewFullZoom, zoom) : zoom
}

export function settlePreviewZoom(zoom: number, direction: number) {
  if (zoom < previewRevealZoom || zoom >= previewFullZoom || !direction) return zoom
  return direction > 0 ? previewFullZoom : atlasPreviewStop
}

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

export function bindAtlas(surface: HTMLElement, draw: (view: AtlasView, aim: Point, approaching: boolean) => void,
  kingdomView: () => AtlasView, focusSettlement: (point: Point) => Point) {
  const center = { x: 0, y: 0 }
  const keys = new Set<string>()
  const panel = surface.parentElement!
  const paused = () => panel.hidden || document.querySelector('dialog[open]') !== null
  const preferredZoom = () => Math.min(2.15, Math.max(1, innerWidth / 356))
  let view: AtlasView = { ...center, zoom: preferredZoom() }
  let target = view.zoom, anchor = center
  let approach: Point | undefined
  let flight: { from: AtlasView, to: AtlasView, start: number, pullback: number } | undefined
  let vx = 0, vy = 0
  let frame = 0, last = 0
  function schedule() {
    if (!frame) frame = requestAnimationFrame(tick)
  }
  function tick(time: number) {
    frame = 0
    if (paused()) {
      clear()
      if (!panel.hidden) draw(view, anchor, false)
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
      const { from, to, start, pullback } = flight
      const progress = Math.min(1, Math.max(0, (time - start) / 530))
      const t = progress * progress * (3 - 2 * progress)
      const zoom = clampZoom(Math.exp(mix(Math.log(from.zoom), Math.log(to.zoom), t) - 4 * t * (1 - t) * pullback))
      view = { x: mix(from.x, to.x, t), y: mix(from.y, to.y, t), zoom }
      if (progress === 1) {
        view = to
        flight = undefined
      }
    } else {
      const gap = Math.log(target / view.zoom)
      const zoom = Math.abs(gap) < .002 ? target : view.zoom * Math.exp(gap * ease)
      if (zoom !== view.zoom) view = zoomAt(view, anchor, anchor, zoom / view.zoom)
      if (approach) {
        const x = mix(view.x, approach.x, ease), y = mix(view.y, approach.y, ease)
        const arrived = zoom === target && Math.hypot(x - approach.x, y - approach.y) * zoom < .5
        view = arrived ? { ...approach, zoom } : { x, y, zoom }
        if (arrived) approach = undefined
      } else {
        view = { x: clampPosition(view.x + vx * dt / zoom), y: clampPosition(view.y + vy * dt / zoom), zoom }
      }
    }
    draw(view, anchor, approach !== undefined)
    last = flight || approach || vx || vy || view.zoom !== target ? time : 0
    if (last) schedule()
  }
  function clearMotion() {
    keys.clear()
    vx = vy = last = 0
    target = view.zoom
    flight = undefined
    approach = undefined
  }
  function inputZoom(from: number, factor: number) {
    const next = clampZoom(from * factor)
    if (factor === 1 || Math.max(from, next) < 4 || Math.min(from, next) >= 13) return next
    return zoomTowardSettlement(view.zoom, from, factor)
  }
  function approachSettlement(aim: Point) {
    approach = focusSettlement({ x: view.x + aim.x / view.zoom, y: view.y + aim.y / view.zoom })
    anchor = center
    vx = vy = 0
  }
  function zoom(factor: number, point: Point) {
    if (paused()) return
    if (flight) clearMotion()
    const zoom = inputZoom(target, factor)
    if (factor < 1) approach = undefined
    if (factor > 1 && !approach && view.zoom < previewSwitchZoom && zoom >= previewRevealZoom) approachSettlement(point)
    target = settlePreviewZoom(zoom, factor - 1)
    if (!approach) anchor = point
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
  let pinchStartZoom: number | undefined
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
    if (touches.size === 2) pinchStartZoom = view.zoom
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
    const zoom = inputZoom(view.zoom, factor)
    view = zoomAt(view, before.anchor, after.anchor, zoom / view.zoom)
    anchor = touches.size > 1 ? after.anchor : center
    target = view.zoom
    schedule()
  }
  surface.onpointerup = surface.onpointercancel = e => {
    touches.delete(e.pointerId)
    if (!touches.size) {
      surface.classList.remove('dragging')
      if (pinchStartZoom !== undefined) {
        const direction = view.zoom - pinchStartZoom
        if (direction > 0 && pinchStartZoom < previewSwitchZoom && view.zoom >= previewRevealZoom) approachSettlement(anchor)
        target = settlePreviewZoom(view.zoom, direction)
        schedule()
      }
      pinchStartZoom = undefined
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
    pinchStartZoom = undefined
    surface.classList.remove('dragging')
  }
  window.addEventListener('blur', clear)
  new MutationObserver(() => {
    if (paused()) clear()
  }).observe(document.body, { subtree: true, attributeFilter: ['open'] })
  function frameOn({ x, y }: Point): AtlasView {
    return { x, y, zoom: Math.min(Math.max(1, Math.min(5, view.zoom)), Math.max(1, innerWidth / 205), Math.max(1, innerHeight / 220)) }
  }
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
    const to = kingdomView()
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return jump(to)
    clear()
    const distance = Math.hypot(view.x - to.x, view.y - to.y)
    const visibleZoom = Math.min(innerWidth, innerHeight) / Math.max(1, distance)
    const pullback = Math.max(0, Math.log(Math.min(view.zoom, to.zoom) / visibleZoom))
    flight = { from: view, to, start: performance.now(), pullback }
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
      if (flight || approach) clearMotion()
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
  return { focus, frameOn, jump }
}
