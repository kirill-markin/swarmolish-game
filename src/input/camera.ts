import { cameraFrame, projection, type Level, type Point, type View } from '../world.ts'
import { airborneGuardOverhang } from '../rendering/guard-health.ts'

const controls = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'])

export function bindCamera(canvas: HTMLCanvasElement, paused: () => boolean, onMove: (view: View) => void, stopBrush: () => void) {
  const hand = document.querySelector<HTMLButtonElement>('#pan')!
  const keys = new Set<string>()
  const taps = new Set<string>()
  let frame: ReturnType<typeof cameraFrame>
  let view: View
  let x = 0, y = 0, edgeX = 0, edgeY = 0, last = 0
  let drag: { id: number, x: number, y: number } | undefined

  function clear() {
    keys.clear()
    taps.clear()
    edgeX = edgeY = 0
    if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id)
    drag = undefined
    canvas.classList.remove('dragging')
  }
  function resize(level: Level): View {
    clear()
    frame = cameraFrame(innerWidth, innerHeight, level, airborneGuardOverhang(level))
    x = Math.max(-frame.limitX, Math.min(frame.limitX, x))
    y = Math.max(-frame.limitNorth, Math.min(frame.limitY, y))
    view = frame.viewAt(x, y)
    hand.hidden = !frame.limitX && !frame.limitY && !frame.limitNorth
    if (hand.hidden) setPan(false)
    return view
  }
  function pan(dx: number, dy: number) {
    x = Math.max(-frame.limitX, Math.min(frame.limitX, x + dx * view.w / innerWidth))
    y = Math.max(-frame.limitNorth, Math.min(frame.limitY, y + dy * view.h / innerHeight))
    const next = frame.viewAt(x, y)
    if (view.cx === next.cx && view.cy === next.cy) return
    view = next
    onMove(view)
  }
  function setPan(enabled: boolean) {
    clear()
    stopBrush()
    hand.ariaPressed = String(enabled)
    canvas.classList.toggle('panning', enabled)
  }
  hand.onclick = () => setPan(hand.ariaPressed !== 'true')
  canvas.addEventListener('pointerdown', e => {
    if (paused()) return
    if (drag) return e.stopImmediatePropagation()
    if (e.button !== 1 && !(e.button === 0 && !e.ctrlKey && canvas.matches('.panning, .empty'))) return
    e.preventDefault()
    e.stopImmediatePropagation()
    stopBrush()
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
    canvas.classList.add('dragging')
    edgeX = edgeY = 0
  }, true)
  canvas.addEventListener('pointermove', e => {
    if (drag) {
      e.stopImmediatePropagation()
      if (drag.id !== e.pointerId) return
      pan(drag.x - e.clientX, drag.y - e.clientY)
      drag.x = e.clientX
      drag.y = e.clientY
    } else if (e.pointerType === 'mouse') {
      const edge = (v: number, size: number) => v < 12 ? -1 : v >= size - 12 ? 1 : 0
      edgeX = edge(e.clientX, innerWidth)
      edgeY = edge(e.clientY, innerHeight)
    }
  }, true)
  canvas.addEventListener('pointerleave', () => { edgeX = edgeY = 0 })
  function release(e: PointerEvent) {
    if (drag?.id !== e.pointerId) return
    if (e.type === 'pointerup') pan(drag.x - e.clientX, drag.y - e.clientY)
    drag = undefined
    canvas.classList.remove('dragging')
  }
  window.addEventListener('pointerup', release)
  window.addEventListener('pointercancel', release)
  canvas.addEventListener('lostpointercapture', release)
  canvas.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault() })
  window.addEventListener('blur', clear)
  window.addEventListener('keydown', e => {
    if (!controls.has(e.code) || paused() || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return
    e.preventDefault()
    if (!e.repeat) taps.add(e.code)
    keys.add(e.code)
  })
  window.addEventListener('keyup', e => keys.delete(e.code))

  function update(time: number) {
    const dt = Math.min(50, time - last)
    last = time
    if (paused()) {
      if (drag || keys.size || taps.size || edgeX || edgeY) clear()
      return
    }
    if (drag) return
    const pressed = (code: string) => keys.has(code) || taps.has(code)
    const down = (key: string, arrow: string) => Number(pressed(key) || pressed(arrow))
    const dx = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') || edgeX
    const dy = down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp') || edgeY
    taps.clear()
    if (dx || dy) {
      const speed = 0.62 * dt / Math.hypot(dx, dy)
      pan(dx * speed, dy * speed)
    }
  }
  return { resize, update, setPan, center(p: Point) { x = p.x; y = p.y * projection } }
}
