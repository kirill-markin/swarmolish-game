import { noteAction } from './play-metrics.ts'

const empty = () => ({ pans: 0, zooms: 0, overviewEntries: 0 })
let counts: ReturnType<typeof empty> | undefined

export function startCameraMetrics() {
  counts = empty()
}

export function stopCameraMetrics() {
  counts = undefined
}

export function countCameraAction(action: keyof ReturnType<typeof empty>) {
  if (!counts) return
  counts[action]++
  noteAction('camera')
}

export function takeCameraMetrics() {
  if (!counts || !(counts.pans || counts.zooms || counts.overviewEntries)) return
  const delta = counts
  counts = empty()
  return delta
}
