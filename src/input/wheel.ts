export const isMac = navigator.platform.startsWith('Mac')

export function trackpadScroll(e: WheelEvent & { wheelDeltaY?: number }, lastPan?: number) {
  if (e.ctrlKey || e.deltaMode !== 0) return false
  if (e.deltaX !== 0) return true
  // Fast vertical scrolling can briefly look exactly like a wheel notch.
  if (lastPan !== undefined && e.timeStamp - lastPan < 100) return true
  const ticks = e.wheelDeltaY
  if (!ticks || ticks === -e.deltaY) return e.deltaY % 100 !== 0 && e.deltaY % 120 !== 0
  // Mac trackpads can also hit 120 units, at three units per pixel.
  return ticks % 120 !== 0 || Math.abs(ticks + 3 * e.deltaY) < 1
}

export function bindTrackpadScroll() {
  let lastPan: number | undefined
  return (e: WheelEvent) => {
    if (!trackpadScroll(e, lastPan)) return false
    lastPan = e.timeStamp
    return true
  }
}
