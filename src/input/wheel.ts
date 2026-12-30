export const isMac = navigator.platform.startsWith('Mac')

export function trackpadScroll(e: WheelEvent & { wheelDeltaY?: number }) {
  if (e.ctrlKey || e.deltaMode !== 0) return false
  // Mac browsers report 120 units per wheel notch. Continuous scrolling can
  // also hit a multiple of 120 because each pixel contributes three units.
  const ticks = e.wheelDeltaY
  return e.deltaX !== 0 || !ticks || ticks % 120 !== 0 || ticks === -3 * e.deltaY
}
