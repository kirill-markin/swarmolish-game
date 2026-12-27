import { projection, radius, type Command, type View } from '../world.ts'

export function bindBrush(canvas: HTMLCanvasElement, getView: () => View, send: (cmd: Command) => void) {
  const cursor = document.querySelector<HTMLElement>('#cursor')!
  let active: number | null = null

  function point(e: PointerEvent) {
    const { w, h, cx, cy } = getView()
    return { x: e.clientX * w / innerWidth - cx, y: (e.clientY * h / innerHeight - cy) / projection }
  }
  function stop() {
    if (active === null) return
    active = null
    send({ type: 'stop' })
  }
  canvas.onpointerdown = e => {
    if (active !== null || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    active = e.pointerId
    send({ type: 'down', ...point(e) })
  }
  canvas.onpointermove = e => {
    const size = 2 * radius * innerWidth / getView().w
    cursor.classList.add('tracking')
    cursor.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;width:${size}px;height:${size * projection}px`
    if (active !== e.pointerId) return
    for (const sample of e.getCoalescedEvents?.() ?? []) send({ type: 'move', ...point(sample) })
    send({ type: 'move', ...point(e) })
  }
  canvas.onpointerup = e => {
    if (active !== e.pointerId) return
    active = null
    send({ type: 'up', ...point(e) })
  }
  canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (active === e.pointerId) stop()
  }
  window.addEventListener('blur', stop)
  return stop
}
