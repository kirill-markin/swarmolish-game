import { atlasTileLevel, battleBlock, districtStep } from '../rendering/atlas-tiles.ts'
import { levelViewport, projection, pursuitRadius, type Level, type Point, type View } from '../world.ts'
import { wizardTargetRadius } from '../wizard.ts'
import { bindHomeHint } from './home-hint.ts'
import { bindWheelGesture } from './wheel.ts'
import { countCameraAction } from '../camera-metrics.ts'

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

type FingerPair = { anchor: Point, span: number }
type TouchGesture = FingerPair & { mode?: 'pan' | 'zoom', waiting?: boolean }

export function touchGesture(view: AtlasView, previous: TouchGesture, current: FingerPair, limits: CameraLimits) {
  let { mode, anchor, span } = previous
  const tolerance = 4
  if (!mode) {
    const shift = Math.hypot(current.anchor.x - anchor.x, current.anchor.y - anchor.y)
    // Both fingers contribute to the change in span. Compare movement per finger.
    const spread = Math.abs(current.span - span) / 2
    const motion = Math.max(shift, spread)
    if (motion <= tolerance) return
    // One finger may arrive a frame late, or stay still for an asymmetric pinch.
    const tied = Math.abs(shift - spread) < motion * .15
    if (tied && !previous.waiting) return { ...previous, waiting: true, mode: undefined, view }
    mode = !tied && shift > spread ? 'pan' : 'zoom'
    // Start at the threshold so the first frame applies only the excess movement.
    if (mode === 'pan') {
      anchor = { x: mix(anchor.x, current.anchor.x, tolerance / shift), y: mix(anchor.y, current.anchor.y, tolerance / shift) }
    } else span += Math.sign(current.span - span) * tolerance
  }
  if (mode === 'pan') return { mode, anchor: current.anchor, span, view: zoomAt(view, anchor, current.anchor, 1) }
  const next = Math.max(current.span - tolerance, Math.min(span, current.span + tolerance))
  const zoom = boundZoom(view.zoom * (next / span), limits)
  return { mode, anchor, span: next, view: zoomAt(view, anchor, anchor, zoom / view.zoom) }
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

export function wizardLessonView(wizard: Point, target: Point, village: Point, width: number, height: number) {
  const pad = wizardTargetRadius
  const rise = (village.y - target.y) * projection
  return fitAtlas({
    left: Math.min(wizard.x, target.x, village.x) - 2 * pad, right: Math.max(wizard.x, target.x, village.x) + 2 * pad,
    top: Math.min(wizard.y, target.y) * projection - 80 - rise, bottom: Math.max(wizard.y, target.y) * projection + pad + rise,
  }, { left: -width * .4, right: width * .4, top: -height * .25, bottom: height * .25 }, 1.5)
}

export function defeatView(from: AtlasView, wizard: Point, progress: number, width: number, height: number): AtlasView {
  const start = atDrawingScale(from.zoom) ? from.zoom : 1 / districtStep
  const end = Math.max(1 / districtStep, Math.min(4, width / 160, height / 150))
  const zoom = start * (end / start) ** progress
  // Close the distance in screen pixels so zooming in cannot push the wizard off screen.
  const remaining = (1 - progress) * Math.min(1, start / zoom)
  return { x: mix(wizard.x, from.x, remaining), y: mix(wizard.y * projection - 34, from.y, remaining), zoom }
}

export function atDrawingScale(zoom: number) {
  return 2 ** atlasTileLevel(zoom) <= districtStep
}

export type CameraLimits = { min: number, max: number, bounds: AtlasBounds, start?: AtlasView }

function projectedBounds(site: Point, level: Pick<Level, 'width' | 'height'>): AtlasBounds {
  const y = Math.round(site.y * projection)
  return {
    left: site.x - level.width / 2, right: site.x + level.width / 2,
    top: y - level.height * projection / 2, bottom: y + level.height * projection / 2,
  }
}

export function capitalView(capital: Point, size: Pick<Level, 'width' | 'height'>, width: number, height: number): AtlasView {
  return fitAtlas(projectedBounds(capital, size), {
    left: -width * .35, right: width * .35, top: -height * .35, bottom: height * .35,
  }, .7)
}

const closestIconZoom = .223
const widestBattleZoom = .224

export function battleResumeView(view: AtlasView): AtlasView {
  return atDrawingScale(view.zoom) ? view : { ...view, zoom: widestBattleZoom }
}

export function homeView(territory: AtlasBounds, width: number, height: number, opening?: { city: Point, village: Point }): AtlasView {
  // Keep the dashes clear of the header and map controls on small screens.
  const halfSpan = (size: number) => Math.min(size * .35, Math.max(size * .25, size / 2 - 70))
  const x = halfSpan(width), y = halfSpan(height)
  const view = fitAtlas(territory, { left: -x, right: x, top: -y, bottom: y }, closestIconZoom)
  if (!opening) return view
  // The castle rises above its anchor. Keep it between the header and
  // lesson panel without moving the kingdom away from the screen center.
  const { city, village } = opening
  const dy = city.y * projection - view.y
  const vertical = Math.max(height * .14, height / 2 - (dy < 0 ? 200 : 170))
  const zoom = Math.min(view.zoom, vertical / Math.abs(dy), x / Math.abs(village.x - view.x),
    (width / 2 - Math.min(width * .2, 100)) / Math.abs(city.x - view.x))
  return { ...view, zoom }
}

export function openingLimits(site: Point, level: Level, width: number, height: number, max: number) {
  const start = battleView(site, levelViewport(width, height, level), width)
  return { min: start.zoom, max, start, bounds: projectedBounds(site, level) }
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
  const zoom = boundZoom(view.zoom, limits)
  let { x, y } = view
  if (start) {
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

export type CameraControls = Readonly<{ zoom: boolean, pan: boolean, confined: boolean, zoomLimited: boolean }>
export type CameraAction = 'zoom' | 'pan' | 'home'
export function bindAtlas(surface: HTMLElement, draw: (view: AtlasView) => void,
  onHome: () => void, stopBrush: () => void, zoomLimits: () => CameraLimits,
  onInput: (action: CameraAction) => void) {
  const center = { x: 0, y: 0 }
  const keys = new Set<string>()
  const homeButton = document.querySelector<HTMLButtonElement>('#home')!
  const closer = document.querySelector<HTMLButtonElement>('#closer')!
  const farther = document.querySelector<HTMLButtonElement>('#farther')!
  let controls: CameraControls
  function setControls(next: CameraControls) {
    if (controls && controls.confined !== next.confined) clear()
    else if (!next.pan && !next.zoom) clearMotion()
    controls = next
    homeButton.disabled = closer.disabled = !next.zoom
    if (!next.zoomLimited || panel.hidden) farther.disabled = !next.zoom || next.zoomLimited
    if (!panel.hidden) schedule()
  }
  const panel = surface.parentElement!
  let frozen = false
  const paused = () => frozen || panel.hidden || document.querySelector('dialog[open]') !== null
  const preferredZoom = () => Math.min(2.15, Math.max(1, innerWidth / 356))
  let view: AtlasView = { ...center, zoom: preferredZoom() }
  const hint = bindHomeHint(() => view, visible => homeButton.classList.toggle('home-hint', visible))
  let target = view.zoom, anchor = center
  let zoomingOut = false
  let flight: { from: AtlasView, to: AtlasView, start: number, pullback: number } | undefined
  let edgeX = 0, edgeY = 0
  let scrollX = 0, scrollY = 0
  let vx = 0, vy = 0
  let frame = 0, last = 0
  function schedule() {
    if (!frame) frame = requestAnimationFrame(tick)
  }
  let navigated = false
  function navigate() {
    navigated = true
    schedule()
    if (!flight && controls.zoom && !controls.zoomLimited && !homeButton.hasAttribute('data-guide')) hint.start()
  }
  function applyLimits(limits: CameraLimits) {
    view = constrainView(view, limits, innerWidth, innerHeight)
    target = boundZoom(target, limits)
    if (controls.zoomLimited) farther.disabled = !controls.zoom || target <= limits.min
  }
  function tick(time: number) {
    frame = 0
    if (frozen) return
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
    applyGesture(limits)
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
      if (zoom !== view.zoom) applyManualZoom(zoomAt(view, anchor, anchor, zoom / view.zoom))
      view = {
        x: clampPosition(view.x + (vx * dt + scrollX) / zoom),
        y: clampPosition(view.y + (vy * dt + scrollY) / zoom),
        zoom,
      }
      scrollX = scrollY = 0
    }
    applyLimits(limits)
    draw(view)
    if (zoomingOut && !controls.zoomLimited && atOverview(view.zoom, limits.min)) {
      zoomingOut = false
      onInput('zoom')
    }
    last = flight || vx || vy || view.zoom !== target ? time : 0
    if (last) schedule()
  }
  function clearMotion() {
    keys.clear()
    stopNonKeyboardMotion()
  }
  function stopNonKeyboardMotion() {
    scrollX = scrollY = 0
    edgeX = edgeY = 0
    if (!keys.size) vx = vy = last = 0
    target = view.zoom
    flight = undefined
    zoomingOut = false
  }
  function applyManualZoom(next: AtlasView) {
    if (atDrawingScale(view.zoom) && !atDrawingScale(next.zoom)) countCameraAction('overviewEntries')
    view = next
  }
  function zoom(factor: number, point: Point) {
    if (paused() || !controls.zoom) return
    if (flight) clearMotion()
    const next = boundZoom(target * factor, zoomLimits())
    if (next === target) return
    zoomingOut = next < target
    target = next
    anchor = point
    navigate()
    return true
  }
  function stepZoom(factor: number, event?: KeyboardEvent) {
    if (zoom(factor, center) && !event?.repeat) countCameraAction('zooms')
  }
  const pointer = (e: MouseEvent) => ({ x: e.clientX - innerWidth / 2, y: e.clientY - innerHeight / 2 })
  const wheelGesture = bindWheelGesture()
  let countedGesture = 0
  function wheel(e: WheelEvent) {
    if (paused()) return
    const { deltaMode, deltaX, deltaY } = e
    if (!deltaX && !deltaY) return
    const motion = wheelGesture.read(e)
    if (!motion) return
    if (motion === 'pan' ? !controls.pan : !controls.zoom || !deltaY) return
    stopBrush()
    edgeX = edgeY = 0
    if (!keys.size) vx = vy = 0
    if (motion === 'pan') {
      if (flight) clearMotion()
      target = view.zoom
      zoomingOut = false
      scrollX += deltaX
      scrollY += deltaY
      onInput('pan')
      navigate()
    } else {
      scrollX = scrollY = 0
      const delta = deltaY * (deltaMode === 0 ? 1 : 16)
      if (!zoom(Math.exp(-delta * (motion === 'pinch' ? .009 : .0016)), pointer(e))) return
    }
    if (countedGesture !== wheelGesture.gesture) {
      countedGesture = wheelGesture.gesture
      countCameraAction(motion === 'pan' ? 'pans' : 'zooms')
    }
  }
  surface.addEventListener('wheel', e => {
    e.preventDefault()
    wheel(e)
  }, { passive: false })

  const touches = new Map<number, { point: Point, capture: Element }>()
  let dragged = false
  function gesture() {
    const [first, second] = touches.values()
    const a = first.point, b = second.point
    return {
      anchor: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    }
  }
  const game = document.querySelector<HTMLElement>('#game')!
  const wizard = surface.querySelector<HTMLElement>('#wizard')!
  function startGesture() {
    const previous: TouchGesture = gesture()
    return { previous, pan: controls.pan, pending: false, counted: false }
  }
  let pairStart: ReturnType<typeof startGesture> | undefined
  // Finger events arrive separately. Apply both together at paint time or before the pair breaks up.
  function applyGesture(limits: CameraLimits) {
    const pair = pairStart
    if (!pair?.pending || touches.size < 2) return
    pair.pending = false
    const next = touchGesture(view, pair.previous, gesture(), limits)
    if (!next) return
    const started = !pair.previous.mode
    pair.previous = next
    if (!next.mode) {
      pair.pending = true
      schedule()
      return
    }
    if (!controls[next.mode] || (next.mode === 'pan' && !pair.pan)) return
    anchor = next.anchor
    if (next.view.zoom !== view.zoom) zoomingOut = next.view.zoom < view.zoom
    if (!pair.counted && (next.mode === 'pan' || next.view.zoom !== view.zoom)) {
      pair.counted = true
      countCameraAction(next.mode === 'pan' ? 'pans' : 'zooms')
    }
    applyManualZoom(next.view)
    target = view.zoom
    if (started && next.mode === 'pan') onInput('pan')
  }
  surface.addEventListener('pointerdown', e => {
    if (paused() || (e.button !== 0 && e.button !== 1)) return
    const finger = e.pointerType === 'touch'
    // A new primary touch cannot belong to an unfinished pair.
    if (finger && e.isPrimary && touches.size) {
      stopBrush()
      clear()
    }
    if (touches.size >= 2) {
      e.stopPropagation()
      return
    }
    dragged = touches.size > 0
    const moveWizard = !dragged && (e.target as Element).closest('#wizard, #destination')
    const aiming = !dragged && e.button === 0 && (e.target as Element).id === 'spell-target'
    const stroke = !dragged && e.target === game && e.button === 0 && !game.classList.contains('empty')
    if (stroke && e.pointerType === 'mouse') stopNonKeyboardMotion()
    else clearMotion()
    if (stroke || moveWizard || aiming) {
      if (finger) touches.set(e.pointerId, { point: pointer(e), capture: aiming ? e.target as Element : moveWizard ? wizard : game })
      return
    }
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
      if (controls.pan && e.pointerType === 'mouse') {
        const edge = (v: number, max: number) => v < 10 ? -1 : v >= max - 10 ? 1 : 0
        const atEdge = edgeX || edgeY
        edgeX = edge(e.clientX, innerWidth)
        edgeY = edge(e.clientY, innerHeight)
        if (!atEdge && (edgeX || edgeY)) countCameraAction('pans')
        if (edgeX || edgeY) navigate()
      }
      return
    }
    if (touch.capture === game || touch.capture === wizard || touch.capture.id === 'spell-target') {
      touch.point = pointer(e)
      return
    }
    e.stopPropagation()
    // Lifting one finger ends the gesture. The other must not drag the map or draw.
    if (pairStart && touches.size === 1) {
      touch.point = pointer(e)
      return
    }
    const p = pointer(e)
    if (!dragged && Math.hypot(touch.point.x - p.x, touch.point.y - p.y) < 5) return
    if (!controls.pan && !(controls.zoom && touches.size > 1)) return
    if (!dragged) countCameraAction('pans')
    dragged = true
    if (!surface.hasPointerCapture(e.pointerId)) surface.setPointerCapture(e.pointerId)
    touch.capture = surface
    surface.classList.add('dragging')
    if (pairStart) pairStart.pending = true
    else {
      view = zoomAt(view, touch.point, p, 1)
      anchor = center
      target = view.zoom
      onInput('pan')
    }
    touch.point = p
    navigate()
  }, true)
  surface.onpointerup = surface.onpointercancel = surface.onlostpointercapture = e => {
    // A transfer to the camera also fires lostpointercapture on the old owner.
    if (e.type === 'lostpointercapture' && touches.get(e.pointerId)?.capture !== e.target) return
    if (!touches.has(e.pointerId)) return
    if (e.type === 'pointerup' && pairStart?.pending) applyGesture(zoomLimits())
    touches.delete(e.pointerId)
    if (!touches.size) {
      pairStart = undefined
      surface.classList.remove('dragging')
    }
  }
  surface.addEventListener('click', e => {
    if (paused() || (dragged && e.detail)) e.stopPropagation()
  }, true)

  function clear() {
    hint.stop()
    wheelGesture.reset()
    pairStart = undefined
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
  function freeze() {
    frozen = true
    clear()
  }
  function start(next: AtlasView) {
    clear()
    view = next
    target = view.zoom
    anchor = center
    schedule()
  }
  function jump(next: AtlasView) {
    navigated = true
    start(next)
  }
  function home() {
    if (paused() || homeButton.disabled) return
    onHome()
    onInput('home')
  }
  function fly(to: AtlasView) {
    if (!controls.zoom) return
    navigated = true
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return jump(to)
    clear()
    const distance = Math.hypot(view.x - to.x, view.y - to.y)
    const visibleZoom = Math.min(innerWidth, innerHeight) / Math.max(1, distance)
    const pullback = Math.max(0, Math.log(Math.min(view.zoom, to.zoom) / visibleZoom))
    flight = { from: view, to, start: performance.now(), pullback }
    target = to.zoom
    schedule()
  }
  homeButton.onclick = home
  closer.onclick = () => stepZoom(1.25)
  farther.onclick = () => stepZoom(.8)
  window.addEventListener('keydown', e => {
    if (paused() || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return
    const key = e.code
    if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(key)) {
      if (!controls.pan) return
      if (flight) clearMotion()
      anchor = center
      if (!e.repeat) {
        if (!keys.size) countCameraAction('pans')
        keys.add(key)
        onInput('pan')
      }
      navigate()
    } else if (key === 'Home') {
      if (!e.repeat) home()
    }
    else if (key === 'Equal' || key === 'NumpadAdd') stepZoom(1.25, e)
    else if (key === 'Minus' || key === 'NumpadSubtract') stepZoom(.8, e)
    else return
    e.preventDefault()
  })
  window.addEventListener('keyup', e => keys.delete(e.code))
  window.addEventListener('resize', schedule)
  return { start, jump, fly, wheel, setControls, freeze, get navigated() { return navigated } }
}
