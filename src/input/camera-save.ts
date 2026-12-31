import type { WorldLayout } from '../generation/campaign-base.ts'
import { maxAtlasZoom, minAtlasZoom, type AtlasBounds, type AtlasView } from './atlas.ts'

const key = 'swarmolish.camera'

export function savedCamera(saved: string | null, runId: string, layout: WorldLayout, bounds: AtlasBounds): AtlasView | undefined {
  if (!saved) return
  const record = JSON.parse(saved)
  if (record?.runId !== runId || record.layout !== layout) return
  const { x, y, zoom } = record
  if (!Number.isFinite(x) || x < bounds.left || x > bounds.right
    || !Number.isFinite(y) || y < bounds.top || y > bounds.bottom
    || !Number.isFinite(zoom) || zoom < minAtlasZoom || zoom > maxAtlasZoom) return
  return { x, y, zoom }
}

export function restoreCamera(runId: string, layout: WorldLayout, bounds: AtlasBounds): AtlasView | undefined {
  try {
    return savedCamera(sessionStorage.getItem(key), runId, layout, bounds)
  } catch (error) {
    console.warn('Cannot restore the map view.', { error })
  }
}

export function saveCamera(runId: string, layout: WorldLayout, { x, y, zoom }: AtlasView) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ runId, layout, x, y, zoom }))
  } catch (error) {
    console.warn('Cannot save the map view.', { error })
  }
}
