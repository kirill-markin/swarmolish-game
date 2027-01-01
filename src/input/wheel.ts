export const isMac = navigator.platform.startsWith('Mac')

type ScrollEvent = WheelEvent & { wheelDeltaY?: number }
type Motion = 'pan' | 'pinch' | 'wheel'

function wheelTicks(e: ScrollEvent) {
  // Some browsers mirror pixel distance in wheelDeltaY instead of reporting notches.
  return e.wheelDeltaY && e.wheelDeltaY !== -e.deltaY ? e.wheelDeltaY : 0
}

export function trackpadScroll(e: ScrollEvent) {
  if (e.ctrlKey || e.deltaMode !== 0) return false
  if (e.deltaX) return true
  const ticks = wheelTicks(e)
  if (!ticks) return e.deltaY % 100 !== 0 && e.deltaY % 120 !== 0
  // Mac trackpads can also hit 120 units, at three units per pixel.
  return ticks % 120 !== 0 || Math.abs(ticks + 3 * e.deltaY) < 1
}

export function bindWheelGesture() {
  let motion: Motion | undefined
  let last = 0
  let gesture = 0

  function read(e: ScrollEvent): Motion | undefined {
    // Wheel events have no end phase. Only accepted samples extend a gesture.
    if (e.timeStamp - last >= 120) motion = undefined
    const previous = motion
    const ticks = wheelTicks(e)
    const scroll = trackpadScroll(e)
    if (e.ctrlKey) {
      if (motion === 'pan') return
      motion = 'pinch'
    } else if (e.deltaMode !== 0 || (!scroll && ticks)) {
      motion = 'wheel'
    } else {
      if (motion === 'pinch' || (motion === 'wheel' && e.deltaX)) return
      // Favor zoom on ambiguous first steps, including 40 px on Mac. Reversals keep the same mode.
      const notch = ticks ? ticks % 120 === 0 : e.deltaY % 40 === 0
      motion ??= scroll && (e.deltaX || !notch) ? 'pan' : 'wheel'
    }
    if (previous !== motion) gesture++
    last = e.timeStamp
    return motion
  }

  return { read, reset() { motion = undefined }, get gesture() { return gesture } }
}
