import { projection, radius, type GameCommand, type View } from '../world.ts'

export function bindBrush(canvas: HTMLCanvasElement, getView: () => View, send: (cmd: GameCommand) => void) {
  const cursor = document.querySelector<HTMLElement>('#cursor')!
  let active: number | null = null

  function inside(e: PointerEvent) {
    return e.clientX >= 0 && e.clientX < innerWidth && e.clientY >= 0 && e.clientY < innerHeight
  }
  function point(e: PointerEvent) {
    const { w, h, cx, cy } = getView()
    return { x: e.clientX * w / innerWidth - cx, y: (e.clientY * h / innerHeight - cy) / projection }
  }
  function stop() {
    cursor.classList.remove('tracking')
    if (active === null) return
    if (canvas.hasPointerCapture(active)) canvas.releasePointerCapture(active)
    active = null
    send({ type: 'stop' })
  }
  canvas.onpointerdown = e => {
    if (active !== null || e.button !== 0 || !inside(e)) return
    canvas.setPointerCapture(e.pointerId)
    active = e.pointerId
    send({ type: 'down', ...point(e) })
  }
  canvas.onpointermove = e => {
    if (active !== null && active !== e.pointerId) return
    if (!inside(e)) return stop()
    const size = 2 * radius * innerWidth / getView().w
    cursor.classList.add('tracking')
    cursor.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;width:${size}px;height:${size * projection}px`
    if (active !== e.pointerId) return
    for (const sample of e.getCoalescedEvents?.() ?? []) {
      if (!inside(sample)) return stop()
      send({ type: 'move', ...point(sample) })
    }
    send({ type: 'move', ...point(e) })
  }
  canvas.onpointerup = e => {
    if (active !== e.pointerId) return
    if (!inside(e)) return stop()
    active = null
    send({ type: 'up', ...point(e) })
  }
  canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (active === e.pointerId) stop()
  }
  window.addEventListener('blur', stop)
  return stop
}
