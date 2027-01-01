import type { Scar } from '../generation/scars.ts'
import type { AtlasView } from '../input/atlas.ts'
import { projection } from '../world-core.ts'
import { atlasStep } from './atlas-tiles.ts'

// The animation is staged in units of 1/200 scar radius. At overview scale a
// subpixel impact becomes a map marker. Its center stays pinned to the target.
export function disasterWindow(center: Scar, view: AtlasView, width: number, height: number) {
  const { zoom } = view
  const radius = Math.max(center.radius, 24 / zoom)
  const dx = view.x - center.x, dy = view.y - center.y * projection
  const reach = radius * (center.ring ? 2.1 : 1.65)
  const halfWidth = width / (2 * zoom), halfHeight = height / (2 * zoom)
  if (Math.abs(dx) > reach + halfWidth || dy < -2.6 * radius - halfHeight || dy > reach + halfHeight) return

  // Crop the *raster*, never the choreography. Snap to whole atlas pixels and
  // keep a margin so ordinary panning can reuse the previous frame.
  const budget = Math.max(halfWidth / 960, halfHeight / 576)
  const step = Math.max(atlasStep(zoom), budget)
  const w = Math.ceil(Math.min(960, halfWidth / step, reach / step) / 64) * 128 + 128
  const h = Math.ceil(Math.min(576, halfHeight / step, 2.6 * radius / step) / 64) * 128 + 128
  const x = Math.round((halfWidth < reach ? dx : 0) / step / 64) * 64 - w / 2
  const y = Math.round((halfHeight < 2.6 * radius ? dy : 0) / step / 64) * 64 - h / 2
  // Blend local details by projected size, independently of abrupt atlas level switches.
  const detailScale = radius * Math.min(zoom, 4, 1 / budget) / 200
  return { w, h, x, y, step, scale: radius / (200 * step), detailScale }
}

export type DisasterWindow = NonNullable<ReturnType<typeof disasterWindow>>
