import type { View } from '../world.ts'
import type { AtlasBounds, AtlasView } from '../input/atlas.ts'

export type Tile = { left: number, top: number, size: number }
export const atlasTileSize = 256
const finestLevel = -10
export const finestTileSize = atlasTileSize * 2 ** finestLevel
export const lastDepthSize = atlasTileSize / 4
export const districtStep = 4
export const battleBlock = 128
export const worldTileApron = 28
export const overviewStep = 256

export function tileStep(size: number) {
  return size / (size <= 8 * atlasTileSize ? 256 : 128)
}

export const inspectionZoom = 2.8
export const prepareZoom = inspectionZoom - .5

// Keep each camera block an integer number of pixels while fitting the full view.
export function battleDensity({ w, h }: View) {
  const scale = Math.min(1, 4096 / w, 3072 / h)
  return Math.floor(scale * battleBlock) / battleBlock
}

export function inspectionDensity(zoom: number) {
  return zoom >= 5 ? 4 : zoom >= inspectionZoom ? 2 : 1
}

export function inspectionFade(zoom: number) {
  return Math.min(1, Math.max(0, (zoom - inspectionZoom) / 1.2))
}

export function atlasTileLevel(zoom: number) {
  if (zoom >= 12) return Math.max(finestLevel, -Math.floor(Math.log2(zoom / 1.5)))
  if (zoom >= inspectionZoom) return -Math.log2(inspectionDensity(zoom))
  // Keep near-native tiles for buildings, spend fewer pixels on wide views.
  const scale = zoom >= .09 && zoom < .7 ? Math.max(.09, zoom * .79) : zoom
  return Math.max(0, Math.round(Math.log2(1 / scale)))
}

export function tileRange(view: AtlasView, width: number, height: number, level: number) {
  const size = atlasTileSize * 2 ** level
  return {
    size,
    left: Math.floor((view.x - width / (2 * view.zoom)) / size) - 1,
    top: Math.floor((view.y - height / (2 * view.zoom)) / size) - 1,
    right: Math.ceil((view.x + width / (2 * view.zoom)) / size),
    bottom: Math.ceil((view.y + height / (2 * view.zoom)) / size),
  }
}

export function tileBounds(tile: Tile): AtlasBounds {
  return { left: tile.left, top: tile.top, right: tile.left + tile.size, bottom: tile.top + tile.size }
}

export function tileKey(tile: Tile) {
  return tile.size + ',' + tile.left + ',' + tile.top
}

export function coversScreen<T>(screen: AtlasBounds, size: number, cache: ReadonlyMap<string, T>) {
  for (let top = Math.floor(screen.top / size) * size; top < screen.bottom; top += size) {
    for (let left = Math.floor(screen.left / size) * size; left < screen.right; left += size) {
      if (!cache.has(tileKey({ left, top, size }))) return false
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
