import { lineLength } from '../lesson.ts'
import { recall } from '../locale/en/tools.ts'
import { eraserRadius, projection, type Brush, type Point, type Tool, type View } from '../world.ts'

export type BrushCommand = Brush | { type: 'select', tool: Tool } | { type: 'stop' } | { type: 'end' }
export type SiteInspection = { district?: number, site?: number }
export type DefensePreview = SiteInspection & { action: string, reserve?: number }
export type BrushPreview = string | DefensePreview

export function brushAction(hint: BrushPreview) {
  return typeof hint === 'string' ? hint : hint.action
}

export function bindBrush(canvas: HTMLElement, paused: () => boolean, getView: () => View, preview: (p: Point) => BrushPreview, footprint: () => number, send: (cmd: BrushCommand) => void, onLine: () => void) {
  const cursor = document.querySelector<HTMLElement>('#cursor')!
  let active: number | null = null
  let tool: Tool | undefined
  let pending: { origin: Point, screen: Point, timer: number } | undefined
  let hovered: Point | undefined
  let defense: DefensePreview | undefined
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
    if (tool === undefined || !hovered) return
    const next = preview(hovered)
    const hint = brushAction(next)
    const erasing = tool === 'eraser' && !hint
    const action = erasing ? recall : hint
    defense = typeof next === 'string' ? undefined : next
    if (cursor.dataset.action !== action) cursor.dataset.action = action
    cursor.classList.toggle('recall', erasing)
    const size = 2 * (erasing ? eraserRadius : footprint()) * innerWidth / getView().w
    cursor.style.width = size + 'px'
    cursor.style.height = size * projection + 'px'
  }
  function track(e: PointerEvent) {
    cursor.classList.add('tracking')
    screen = { x: e.clientX, y: e.clientY }
    hovered = point(e)
    refresh()
    cursor.style.left = e.clientX + 'px'
    cursor.style.top = e.clientY + 'px'
    return hovered
  }
  // Measure from the first open ground so blocked strokes and small shakes do not count as a line.
  function measure(p: Point) {
    if (tool === 'eraser' || brushAction(preview(p))) return
    start ??= p
    if (Math.hypot(p.x - start.x, p.y - start.y) >= lineLength) onLine()
  }
  function stop() {
    screen = hovered = undefined
    defense = undefined
    cursor.classList.remove('tracking')
    if (active === null) return
    if (canvas.hasPointerCapture(active)) canvas.releasePointerCapture(active)
    active = null
    if (pending) {
      clearTimeout(pending.timer)
      pending = undefined
      return
    }
    if (tool !== undefined) send({ type: 'stop' })
  }
  function begin(origin: Point) {
    send({ type: 'down', ...origin })
    start = undefined
    measure(origin)
  }
  function restartHeldStroke() {
    if (active === null || tool === undefined || !hovered || pending) return
    if (paused() || !canvas.hasPointerCapture(active)) return stop()
    begin(hovered)
  }
  function setTool(next: Tool | undefined) {
    const previous = tool
    tool = next
    canvas.classList.toggle('empty', tool === undefined)
    if (tool === undefined) {
      if (active === null || pending) return stop()
      defense = undefined
      if (previous !== undefined) send({ type: 'end' })
      return
    }
    // Recall samples both the battlefield and open country. Troops use only one.
    const resume = active !== null && !pending && previous !== tool &&
      (previous === undefined || previous === 'eraser' || tool === 'eraser')
    if (resume && previous !== undefined) send({ type: 'end' })
    send({ type: 'select', tool })
    if (resume) restartHeldStroke()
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
    // Before the world camera attaches, both fingers reach the battlefield directly.
    if (e.pointerType === 'touch' && !e.isPrimary) return stop()
    if (tool === undefined || paused() || active !== null || e.button !== 0 || e.ctrlKey || !inside(e)) return
    const origin = track(e)
    canvas.setPointerCapture(e.pointerId)
    active = e.pointerId
    if (e.pointerType === 'touch') {
      pending = { origin, screen: { x: e.clientX, y: e.clientY }, timer: window.setTimeout(commitTouch, 100) }
    } else begin(origin)
  }
  canvas.onpointermove = e => {
    if (paused() || (active === null ? tool === undefined : active !== e.pointerId)) return
    if (!inside(e)) return stop()
    const position = track(e)
    if (tool === undefined || active !== e.pointerId) return
    if (pending) {
      if (Math.hypot(e.clientX - pending.screen.x, e.clientY - pending.screen.y) < 10) return
      commitTouch()
    }
    for (const sample of e.getCoalescedEvents?.() ?? []) {
      if (!inside(sample)) return stop()
      send({ type: 'move', ...point(sample) })
    }
    send({ type: 'move', ...position })
    measure(position)
  }
  canvas.onpointerup = e => {
    if (active !== e.pointerId) return
    if (tool === undefined || !inside(e)) return stop()
    commitTouch()
    if (active !== e.pointerId) return
    active = null
    send({ type: 'up', ...point(e) })
  }
  canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (active === e.pointerId) stop()
  }
  canvas.onpointerleave = () => {
    if (active === null) stop()
  }
  function moved() {
    if (!screen) return
    hovered = point({ clientX: screen.x, clientY: screen.y })
    refresh()
    if (active !== null && tool !== undefined && !pending) {
      send({ type: 'move', ...hovered })
      measure(hovered)
    }
  }
  return { stop, restartHeldStroke, setTool, refresh, moved, holding: () => active !== null, hoveredDefense: () => defense }
}
