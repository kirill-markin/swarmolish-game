import { lineLength } from '../lesson.ts'
import { eraserRadius, projection, type Point, type View } from '../world.ts'
import type { GameCommand } from '../simulation/worker-protocol.ts'

export type BrushPreview = string | { action: string, reserve: number }

export function bindBrush(canvas: HTMLElement, paused: () => boolean, getView: () => View, preview: (p: Point) => BrushPreview, footprint: () => number, send: (cmd: GameCommand) => void, onLine: () => void) {
  const cursor = document.querySelector<HTMLElement>('#cursor')!
  let active: number | null = null
  let pending: { origin: Point, screen: Point, timer: number } | undefined
  let hovered: Point | undefined
  let reserve: number | undefined
  let screen: Point | undefined
  let start: Point | undefined

  function inside(e: PointerEvent) {
    return e.clientX >= 0 && e.clientX < innerWidth && e.clientY >= 0 && e.clientY < innerHeight
  }
  function point(e: Pick<PointerEvent, 'clientX' | 'clientY'>) {
    const { w, h, cx, cy } = getView()
    return { x: e.clientX * w / innerWidth - cx, y: (e.clientY * h / innerHeight - cy) / projection }
  }
  function refresh() {
    if (!hovered) return
    const next = preview(hovered)
    const action = typeof next === 'string' ? next : next.action
    reserve = typeof next === 'string' ? undefined : next.reserve
    if (cursor.dataset.action !== action) cursor.dataset.action = action
    const size = 2 * (action === 'Erase' ? eraserRadius : footprint()) * innerWidth / getView().w
    cursor.style.width = size + 'px'
    cursor.style.height = size * projection + 'px'
  }
  function track(e: PointerEvent) {
    cursor.classList.add('tracking')
    screen = { x: e.clientX, y: e.clientY }
    hovered = point(e)
    refresh()
    cursor.style.setProperty('--label-offset', Math.max(90 - e.clientX, Math.min(0, innerWidth - 90 - e.clientX)) + 'px')
    cursor.style.left = e.clientX + 'px'
    cursor.style.top = e.clientY + 'px'
  }
  // Measure from the first open ground so blocked strokes and small shakes do not count as a line.
  function measure(p: Point) {
    if (preview(p)) return
    start ??= p
    if (Math.hypot(p.x - start.x, p.y - start.y) >= lineLength) onLine()
  }
  function stop() {
    screen = hovered = undefined
    reserve = undefined
    cursor.classList.remove('tracking')
    if (active === null) return
    if (canvas.hasPointerCapture(active)) canvas.releasePointerCapture(active)
    active = null
    if (pending) {
      clearTimeout(pending.timer)
      pending = undefined
      return
    }
    send({ type: 'stop' })
  }
  function begin(origin: Point) {
    send({ type: 'down', ...origin })
    start = undefined
    measure(origin)
  }
  function commitTouch() {
    if (!pending) return
    if (paused()) return stop()
    const { origin, timer } = pending
    clearTimeout(timer)
    pending = undefined
    begin(origin)
  }
  canvas.onpointerdown = e => {
    if (paused() || active !== null || e.button !== 0 || e.ctrlKey || !inside(e)) return
    track(e)
    canvas.setPointerCapture(e.pointerId)
    active = e.pointerId
    if (e.pointerType === 'touch') {
      pending = { origin: point(e), screen: { x: e.clientX, y: e.clientY }, timer: window.setTimeout(commitTouch, 100) }
    } else begin(point(e))
  }
  canvas.onpointermove = e => {
    if (paused() || (active !== null && active !== e.pointerId)) return
    if (!inside(e)) return stop()
    track(e)
    if (active !== e.pointerId) return
    if (pending) {
      if (Math.hypot(e.clientX - pending.screen.x, e.clientY - pending.screen.y) < 10) return
      commitTouch()
    }
    for (const sample of e.getCoalescedEvents?.() ?? []) {
      if (!inside(sample)) return stop()
      send({ type: 'move', ...point(sample) })
    }
    send({ type: 'move', ...point(e) })
    measure(point(e))
  }
  canvas.onpointerup = e => {
    if (active !== e.pointerId) return
    if (!inside(e)) return stop()
    commitTouch()
    if (active !== e.pointerId) return
    active = null
    send({ type: 'up', ...point(e) })
  }
  canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (active === e.pointerId) stop()
  }
  function moved() {
    if (!screen) return
    hovered = point({ clientX: screen.x, clientY: screen.y })
    refresh()
    if (active !== null && !pending) {
      send({ type: 'move', ...hovered })
      measure(hovered)
    }
  }
  return { stop, refresh, moved, hoveredReserve: () => reserve }
}
