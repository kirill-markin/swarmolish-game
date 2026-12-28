import type { AtlasBounds, AtlasView } from '../input/atlas.ts'

export type Tile = { left: number, top: number, size: number }
export const atlasTileSize = 256
export const worldTileApron = 10
export const districtStep = 4

export function atlasTileLevel(zoom: number) {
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

export function tilesFor({ left, top, right, bottom, size }: ReturnType<typeof tileRange>, view: AtlasView) {
  const tiles: Tile[] = []
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) tiles.push({ left: col * size, top: row * size, size })
  }
  const distance = (tile: Tile) => (tile.left + size / 2 - view.x) ** 2 + (tile.top + size / 2 - view.y) ** 2
  return tiles.sort((a, b) => distance(a) - distance(b))
}
