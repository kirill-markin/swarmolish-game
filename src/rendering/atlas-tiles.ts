import type { View } from '../world.ts'
import type { AtlasBounds, AtlasView } from '../input/atlas.ts'

export type Tile = { left: number, top: number, size: number }
export const atlasTileSize = 256
export const districtStep = 4
export const fineTerrainStep = 2
export const battleBlock = 128
export const worldTileApron = 28
export const overviewStep = 256

export function tileStep(size: number) {
  return size / atlasTileSize
}

export const inspectionZoom = 2.1
export const prepareZoom = 2

// Keep each camera block an integer number of pixels while fitting the full view.
export function battleDensity({ w, h }: View, target: number) {
  while (target > 1 && Math.max(w, h) * target > 4096) target /= 2
  if (target > 1) return target
  const scale = Math.min(target, 4096 / w, 3072 / h)
  return Math.floor(scale * battleBlock) / battleBlock
}

export function actorDensity(view: View, terrainDensity: number, zoom: number) {
  return battleDensity(view, zoom >= inspectionZoom ? Math.max(2, terrainDensity) : terrainDensity)
}

// The power-of-two levels also serve as previews while zooming.
export function atlasTileLevel(zoom: number) {
  if (zoom >= inspectionZoom) return zoom >= 5 ? -2 : -1
  if (zoom < .07) return 4 + Math.ceil(Math.log2(.07 / zoom))
  const scale = zoom >= .09 && zoom < .7 ? Math.max(.09, zoom * .79) : zoom
  return Math.max(0, Math.round(Math.log2(1 / scale)))
}

export const intermediateSteps = new Map([
  [16, { step: 12, minZoom: .08 }],
  [32, { step: 24, minZoom: .0525 }],
  [64, { step: 48, minZoom: .02625 }],
  [128, { step: 96, minZoom: .013125 }],
  [256, { step: 192, minZoom: .0065625 }],
])

export function atlasStep(zoom: number) {
  const base = 2 ** atlasTileLevel(zoom)
  const detail = intermediateSteps.get(base)
  return detail && zoom >= detail.minZoom ? detail.step : base
}

export function tileRange(view: AtlasView, width: number, height: number, step: number) {
  const size = atlasTileSize * step
  return {
    size,
    left: Math.floor((view.x - width / (2 * view.zoom)) / size) - 1,
    top: Math.floor((view.y - height / (2 * view.zoom)) / size) - 1,
    right: Math.floor((view.x + width / (2 * view.zoom)) / size) + 1,
    bottom: Math.floor((view.y + height / (2 * view.zoom)) / size) + 1,
  }
}

export function tileBounds(tile: Tile): AtlasBounds {
  return { left: tile.left, top: tile.top, right: tile.left + tile.size, bottom: tile.top + tile.size }
}

export function tileKey(tile: Tile) {
  return tile.size + ',' + tile.left + ',' + tile.top
}

export function coversScreen<T>(screen: AtlasBounds, size: number, cache: ReadonlyMap<string, T>, ready?: (tile: T) => boolean) {
  for (let top = Math.floor(screen.top / size) * size; top < screen.bottom; top += size) {
    for (let left = Math.floor(screen.left / size) * size; left < screen.right; left += size) {
      const tile = cache.get(tileKey({ left, top, size }))
      if (tile === undefined || ready && !ready(tile)) return false
    }
  }
  return true
}

export function tilesFor({ left, top, right, bottom, size }: ReturnType<typeof tileRange>, view: AtlasView) {
  const tiles: Tile[] = []
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) tiles.push({ left: col * size, top: row * size, size })
  }
  const distance = (tile: Tile) => (tile.left + size / 2 - view.x) ** 2 + (tile.top + size / 2 - view.y) ** 2
  return tiles.sort((a, b) => distance(a) - distance(b))
}
