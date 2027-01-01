import { sculptures, sculptureVariants } from '../content/ornaments.ts'
import { biomeFor, type Biome } from '../content/biomes.ts'
import { projection, type Level } from '../world.ts'

export const forestFade = 110
export const treeTile = { width: 40, top: 44, height: 46 }
export const ridgeHeight = 192
export const canopyTile = { width: 100, top: 116, height: 120 }
export function groveExtent(step: number) {
  return canopyTile.height * (step <= 8 ? 1 : 3.5)
}
export const landscapeHeight = ridgeHeight + canopyTile.height
export const treeVariants = 3
export const treeWidth = 10 * treeVariants * treeTile.width
export const sculptureTile = { width: 32, top: 32, height: 38 }
export const sculptureCount = sculptures.length * sculptureVariants
export const ridgeX = treeWidth + sculptureCount * sculptureTile.width

const obstacleRows = { oak: 0, needle: treeTile.height }

export function obstacleRow(biome: number): number {
  return obstacleRows[biomeFor(biome).battleArt.obstacle]
}

// The painted ground reaches past the battlefield on every side, with the battlefield in the middle.
export function groundCenter({ width, height }: Pick<Level, 'width' | 'height'>) {
  return { cx: Math.ceil(width / 2) + 128, cy: Math.ceil(height * projection / 2) + 128 }
}

export function fadeEdges(ctx: OffscreenCanvasRenderingContext2D, biome: Biome) {
  const { width, height } = ctx.canvas
  const cx = width / 2, cy = height / 2
  const edge = biomeFor(biome).sketch.edge
  for (const [dx, dy] of [[cx, 0], [-cx, 0], [0, cy], [0, -cy]]) {
    const fade = ctx.createLinearGradient(cx, cy, cx + dx, cy + dy)
    fade.addColorStop(1 - forestFade / Math.abs(dx || dy), edge + '00')
    fade.addColorStop(1, edge)
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, width, height)
  }
}
