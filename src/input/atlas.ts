import { atlasTileLevel, battleBlock, districtStep } from '../rendering/atlas-tiles.ts'
import { levelViewport, projection, pursuitRadius, type Level, type Point, type View } from '../world.ts'

export type AtlasView = Point & { zoom: number }
export type AtlasBounds = { left: number, top: number, right: number, bottom: number }

export const minAtlasZoom = 2 ** -12
export const maxAtlasZoom = 2048

export function inspectionAt(zoom: number, inspecting: boolean) {
  return inspecting ? zoom > 26 : zoom >= 32
}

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

export function districtView(site: Point, view: AtlasView, width: number, height: number): View {
  const w = width / view.zoom, h = height / view.zoom
  return { w, h, cx: w / 2 - view.x + site.x, cy: h / 2 - view.y + Math.round(site.y * projection) }
}

// Move the canvases in blocks, leaving at least one block beyond the viewport.
export function battleWindow(screen: View): View {
  const snap = (n: number) => Math.floor(n / battleBlock) * battleBlock
  const w = snap(screen.w) + 3 * battleBlock, h = snap(screen.h) + 3 * battleBlock
  return { w, h, cx: w / 2 + snap(screen.cx - screen.w / 2),
    cy: h / 2 + snap(screen.cy - screen.h / 2) }
}

export function inBattleReach(site: Point, bounds: AtlasBounds, crop?: Pick<Level, 'width' | 'height'>) {
  const x = Math.max(bounds.left - site.x, site.x - bounds.right, 0)
  const row = site.y * projection
  const y = Math.max(bounds.top - row, row - bounds.bottom, 0) / projection
  // Keep the existing roaming margin and cover pursuit from the corners of large crops.
  if (x * x + y * y <= (pursuitRadius + 640) ** 2) return true
  return !!crop && Math.max(0, x - crop.width / 2) ** 2 + Math.max(0, y - crop.height / 2) ** 2 <= pursuitRadius ** 2
}

export function focusScale(width: number, height: number) {
  const fit = Math.min(width / 792, (height - 156) / 426)
  return Math.max(1.25, Math.min(2.4, fit * .78) * 1.15)
}

export function atDrawingScale(zoom: number) {
  return 2 ** atlasTileLevel(zoom) <= districtStep
}

export type CameraLimits = { min: number, max: number, bounds: AtlasBounds, start?: AtlasView }

export function openingLimits(site: Point, level: Level, width: number, height: number, max: number) {
  const start = battleView(site, levelViewport(width, height, level), width)
  const y = Math.round(site.y * projection)
  return { min: start.zoom, max, start, bounds: {
    left: site.x - level.width / 2, right: site.x + level.width / 2,
    top: y - level.height * projection / 2, bottom: y + level.height * projection / 2,
  } }
}

const atOverview = (zoom: number, min: number) => zoom <= min * (1 + Number.EPSILON)

// Wheel and button steps multiply the scale. Equal steps should fill equal lengths.
export function zoomOutProgress(zoom: number, { min, max }: CameraLimits) {
  if (atOverview(zoom, min)) return 1
  return Math.max(0, Math.log(max / zoom) / Math.log(max / min))
}

function boundZoom(value: number, { min, max }: CameraLimits) {
  return Math.max(min, Math.min(max, value))
}

export function constrainView(view: AtlasView, limits: CameraLimits, width: number, height: number): AtlasView {
  const { bounds, start } = limits
  let { x, y, zoom } = view
  if (start) {
    zoom = boundZoom(zoom, limits)
    // At the opening scale there is no room to pan. Zooming in frees space on each side.
    const inset = (1 / start.zoom - 1 / zoom) / 2
    x = Math.max(start.x - width * inset, Math.min(start.x + width * inset, x))
    y = Math.max(start.y - height * inset, Math.min(start.y + height * inset, y))
  }
  return {
    x: Math.max(bounds.left, Math.min(bounds.right, x)),
    y: Math.max(bounds.top, Math.min(bounds.bottom, y)),
    zoom,
  }
}

export type CameraControls = Readonly<{ zoom: boolean, pan: boolean, confined: boolean }>
export function bindAtlas(surface: HTMLElement, draw: (view: AtlasView) => void,
  onHome: () => void, stopBrush: () => void, zoomLimits: () => CameraLimits,
  onInput: (action: 'zoom' | 'pan') => void) {
  const center = { x: 0, y: 0 }
  let inspecting = false
  let panRevision = 0
  const canPan = () => inspecting || controls.pan
  function pan() {
    panRevision++
    if (!inspecting) onInput('pan')
  }

  const keys = new Set<string>()
  const homeButton = document.querySelector<HTMLButtonElement>('#home')!
  const closer = document.querySelector<HTMLButtonElement>('#closer')!
  const farther = document.querySelector<HTMLButtonElement>('#farther')!
  let controls: CameraControls
  function setControls(next: CameraControls) {
    if (controls && controls.confined !== next.confined) {
      clear()
      schedule()
    } else if (!next.pan && !next.zoom) clearMotion()
    controls = next
    homeButton.disabled = closer.disabled = !next.zoom
    if (!next.confined || panel.hidden) farther.disabled = !next.zoom || next.confined
  }
  const panel = surface.parentElement!
  const paused = () => panel.hidden || document.querySelector('dialog[open]') !== null
  const preferredZoom = () => Math.min(2.15, Math.max(1, innerWidth / 356))
  let view: AtlasView = { ...center, zoom: preferredZoom() }
  let target = view.zoom, anchor = center
  let zoomingOut = false
  let flight: { from: AtlasView, to: AtlasView, start: number, pullback: number } | undefined
  let edgeX = 0, edgeY = 0
  let vx = 0, vy = 0
  let frame = 0, last = 0
  function schedule() {
    if (!frame) frame = requestAnimationFrame(tick)
  }
  function applyLimits(limits: CameraLimits) {
    view = constrainView(view, limits, innerWidth, innerHeight)
    if (limits.start) {
      target = boundZoom(target, limits)
      farther.disabled = target <= limits.min
    }
  }
  function tick(time: number) {
    frame = 0
    if (panel.hidden) return clear()
    const limits = zoomLimits()
    if (paused()) {
      clear()
      applyLimits(limits)
      draw(view)
      return
    }
    if (!controls.zoom && !atDrawingScale(view.zoom)) {
      target = focusScale(innerWidth, innerHeight)
      view = { ...view, zoom: target }
    }
    const dt = last ? Math.min((time - last) / 1000, .04) : 1 / 60
    const down = (arrow: string, key: string) => Number(keys.has(arrow) || keys.has(key))
    const dx = down('ArrowRight', 'KeyD') - down('ArrowLeft', 'KeyA') || edgeX
    const dy = down('ArrowDown', 'KeyS') - down('ArrowUp', 'KeyW') || edgeY
    const speed = 610 / Math.max(1, Math.hypot(dx, dy))
    const ease = 1 - Math.exp(-17 * dt)
    vx += (dx * speed - vx) * ease
    vy += (dy * speed - vy) * ease
    if (Math.abs(vx) < .5) vx = 0
    if (Math.abs(vy) < .5) vy = 0
    if (inspecting && (dx || dy)) panRevision++
    if (flight) {
      const { from, to, start, pullback } = flight
      const progress = Math.min(1, Math.max(0, (time - start) / 530))
      const t = progress * progress * (3 - 2 * progress)
      const zoom = boundZoom(Math.exp(mix(Math.log(from.zoom), Math.log(to.zoom), t) - 4 * t * (1 - t) * pullback), limits)
      view = { x: mix(from.x, to.x, t), y: mix(from.y, to.y, t), zoom }
      if (progress === 1) {
        view = to
        flight = undefined
      }
    } else {
      const gap = Math.log(target / view.zoom)
      const zoom = Math.abs(gap) < .002 ? target : view.zoom * Math.exp(gap * ease)
      if (zoom !== view.zoom) view = zoomAt(view, anchor, anchor, zoom / view.zoom)
      view = { x: clampPosition(view.x + vx * dt / zoom), y: clampPosition(view.y + vy * dt / zoom), zoom }
    }
    applyLimits(limits)
    reportGesture()
    draw(view)
    if (zoomingOut && !limits.start && atOverview(view.zoom, limits.min)) {
      zoomingOut = false
      onInput('zoom')
    }
    last = flight || vx || vy || view.zoom !== target ? time : 0
    if (last) schedule()
  }
  function clearMotion() {
    keys.clear()
    edgeX = edgeY = vx = vy = last = 0
    target = view.zoom
    flight = undefined
    zoomingOut = false
  }
  function zoom(factor: number, point: Point) {
    if (paused() || !controls.zoom) return
    if (flight) clearMotion()
    // A long wheel burst can queue several orders of magnitude beyond this frame.
    // Reversing near inspection should immediately move away from the displayed scale.
    const reverse = (inspecting || inspectionAt(target, false)) && (target - view.zoom) * (factor - 1) < 0
    const next = boundZoom((reverse ? view.zoom : target) * factor, zoomLimits())
    if (next === target) return
    zoomingOut = next < target
    target = next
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
    if (!controls.zoom) return
    stopBrush()
    wheel(e)
  }, { passive: false })

  const touches = new Map<number, { point: Point, capture: Element }>()
  let dragged = false, suppressClick = false
  function gesture() {
    const [first, second] = touches.values()
    const a = first.point, b = second?.point
    return b ? {
      anchor: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    } : { anchor: a, span: 1 }
  }
  const game = document.querySelector<HTMLElement>('#game')!
  let drawing: number | undefined
  function startGesture() {
    return { ...gesture(), view, pan: canPan(), reported: false, panning: false }
  }
  let pairStart: ReturnType<typeof startGesture> | undefined
  // Each finger moves in a separate event. Judge the combined motion once per frame.
  function reportGesture() {
    if (!pairStart || pairStart.panning || (pairStart.reported && !inspecting) || touches.size < 2) return
    const { anchor, span } = gesture()
    const shift = Math.hypot(anchor.x - pairStart.anchor.x, anchor.y - pairStart.anchor.y)
    const spread = Math.abs(span - pairStart.span)
    if (shift > 8 && (inspecting || shift > spread / 2) && pairStart.pan && canPan()) {
      pairStart.panning = true
      pan()
    } else if (spread <= 8 || view.zoom === pairStart.view.zoom || !controls.zoom) return
    pairStart.reported = true
  }
  surface.addEventListener('pointerdown', e => {
    if (paused() || (e.button !== 0 && e.button !== 1)) return
    clearMotion()
    suppressClick = dragged = touches.size > 0
    if (!inspecting && !dragged && e.target === game && e.button === 0 && (e.pointerType === 'touch' || !game.matches('.empty'))) {
      if (e.pointerType === 'touch') {
        drawing = e.pointerId
        touches.set(e.pointerId, { point: pointer(e), capture: game })
      }
      return
    }
    drawing = undefined
    stopBrush()
    e.stopPropagation()
    // Capture on the pressed button so a stationary tap still activates it.
    const capture = dragged ? surface : (e.target as Element).closest('button') ?? surface
    touches.set(e.pointerId, { point: pointer(e), capture })
    if (dragged) {
      pairStart = startGesture()
      for (const [id, touch] of touches) {
        surface.setPointerCapture(id)
        touch.capture = surface
      }
    } else {
      capture.setPointerCapture(e.pointerId)
    }
  }, true)
  surface.addEventListener('pointerleave', () => { edgeX = edgeY = 0 })
  surface.addEventListener('pointermove', e => {
    if (paused()) return clear()
    const touch = touches.get(e.pointerId)
    if (!touch) {
      if (canPan() && e.pointerType === 'mouse') {
        const edge = (v: number, max: number) => v < 10 ? -1 : v >= max - 10 ? 1 : 0
        edgeX = edge(e.clientX, innerWidth)
        edgeY = edge(e.clientY, innerHeight)
        if (edgeX || edgeY) schedule()
      }
      return
    }
    if (drawing === e.pointerId) {
      touch.point = pointer(e)
      return
    }
    e.stopPropagation()
    // At drawing scale the remaining finger must not drag the map or draw.
    if (pairStart && touches.size === 1) return
    const p = pointer(e)
    if (!dragged && Math.hypot(touch.point.x - p.x, touch.point.y - p.y) < 5) return
    if (!canPan() && !(controls.zoom && touches.size > 1)) return
    suppressClick = dragged = true
    if (!surface.hasPointerCapture(e.pointerId)) surface.setPointerCapture(e.pointerId)
    touch.capture = surface
    surface.classList.add('dragging')
    const before = pairStart ?? gesture()
    const from = pairStart?.view ?? view
    touch.point = p
    const after = gesture()
    const factor = after.span / before.span
    const zoom = controls.zoom ? boundZoom(from.zoom * factor, zoomLimits()) : from.zoom
    const translate = canPan() && (!pairStart || pairStart.pan)
    if (pairStart) zoomingOut = zoom < (inspecting ? view.zoom : from.zoom)
    view = zoomAt(from, before.anchor, translate ? after.anchor : before.anchor, zoom / from.zoom)
    if (!pairStart) pan()
    anchor = pairStart ? (translate ? after.anchor : before.anchor) : center
    target = view.zoom
    schedule()
  }, true)
  surface.onpointerup = surface.onpointercancel = e => {
    if (drawing === e.pointerId) drawing = undefined
    if (e.type === 'pointerup') reportGesture()
    touches.delete(e.pointerId)
    if (!touches.size) {
      pairStart = undefined
      surface.classList.remove('dragging')
    } else if (touches.size >= 2) pairStart = startGesture()
    else {
      dragged = false
      if (inspecting) pairStart = undefined
    }
  }
  surface.addEventListener('click', e => {
    if (paused() || (suppressClick && e.detail)) e.stopPropagation()
  }, true)

  function clear() {
    drawing = undefined
    pairStart = undefined
    clearMotion()
    if (touches.size) suppressClick = true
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
  function home() {
    if (paused() || homeButton.disabled) return
    onHome()
  }
  function fly(to: AtlasView) {
    if (!controls.zoom) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return jump(to)
    clear()
    anchor = center
    const distance = Math.hypot(view.x - to.x, view.y - to.y)
    const visibleZoom = Math.min(innerWidth, innerHeight) / Math.max(1, distance)
    const pullback = Math.max(0, Math.log(Math.min(view.zoom, to.zoom) / visibleZoom))
    flight = { from: view, to, start: performance.now(), pullback }
    target = to.zoom
    schedule()
  }
  homeButton.onclick = home
  closer.onclick = () => zoom(1.25, center)
  farther.onclick = () => zoom(.8, center)
  window.addEventListener('keydown', e => {
    if (paused() || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return
    const key = e.code
    if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(key)) {
      if (!canPan()) return
      if (flight) clearMotion()
      anchor = center
      if (!e.repeat) {
        keys.add(key)
        pan()
      }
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
  function setInspection(active: boolean) {
    inspecting = active
    if (active && touches.size === 1) pairStart = undefined
    if (!active && !controls.pan) {
      keys.clear()
      edgeX = edgeY = vx = vy = 0
    }
    if (active && drawing !== undefined) {
      touches.delete(drawing)
      drawing = undefined
    }
  }

  // The renderer owns the lock. Apply only this frame's projected center, preserving zoom momentum.
  const inspectionCamera = {
    get view(): Readonly<AtlasView> { return view },
    get anchor(): Readonly<Point> { return anchor },
    get panRevision() { return panRevision },
    get panning() { return !!(vx || vy || edgeX || edgeY || keys.size || (pairStart ? pairStart.panning : touches.size && dragged)) },
    get releasing() { return !!flight || target < view.zoom || !!pairStart && zoomingOut || inspecting && !inspectionAt(view.zoom, true) },
    focus(point: Point) {
      if (!inspecting || paused() || inspectionCamera.panning || inspectionCamera.releasing) return
      const next = constrainView({ x: point.x, y: point.y, zoom: view.zoom }, zoomLimits(), innerWidth, innerHeight)
      if (pairStart) {
        const start = pairStart.view
        pairStart.view = { x: start.x + (next.x - view.x), y: start.y + (next.y - view.y), zoom: start.zoom }
      }
      view = next
      draw(view)
    },
  }
  return { jump, fly, wheel, setControls, setInspection, inspectionCamera }
}
