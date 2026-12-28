import type { Biome } from '../content/races.ts'
import { moatGeometry } from '../fort.ts'
import { woodland } from '../generation/woodland.ts'
import { cellAt, tile, trailWidth, walkable, type Ground } from '../terrain.ts'
import { projection, type Level } from '../world.ts'
import { paint } from './contour.ts'
import { fadeEdges, groundCenter } from './landscape.ts'
import { pixels } from './pixels.ts'

const palette: Record<Biome, Record<Ground | 'road', number>> = {
  grassland: {
    grass: 0x8abc4e, high: 0xb8d25e, slope: 0xa3c656, cliff: 0x8e5541, ravine: 0x382735,
    water: 0x227799, mountain: 0x967064, tree: 0x3f7440, road: 0xdcae62,
  },
  inferno: {
    grass: 0x80464b, high: 0xb55340, slope: 0x9b4d46, cliff: 0x442941, ravine: 0x211c30,
    water: 0xff6d12, mountain: 0x4f3a52, tree: 0x392038, road: 0xd3956a,
  },
}
const hex = (color: number) => '#' + color.toString(16).padStart(6, '0')
export const grassColor = (biome: Biome) => hex(palette[biome].grass)

// The ground to play on while the worker paints. One flat color per terrain cell.
export function sketch(level: Level): OffscreenCanvas {
  const { width, height, terrain, fort } = level
  const colors = palette[level.biome]
  const { cx, cy } = groundCenter(level)
  const { canvas, ctx, box } = pixels(2 * cx, 2 * cy)
  const left = -width / 2 - Math.ceil((cx - width / 2) / tile) * tile
  const top = -height / 2 - Math.ceil((cy / projection - height / 2) / tile) * tile
  const cells = pixels(Math.ceil(-2 * left / tile), Math.ceil(-2 * top / tile))
  const { width: cols, height: rows } = cells.canvas
  const image = cells.ctx.createImageData(cols, rows)
  const wooded = woodland(level)
  const inside = (x: number, y: number) => Math.abs(x) < width / 2 && Math.abs(y) < height / 2
  const groundAt = (x: number, y: number): Ground => {
    if (!inside(x, y)) return wooded({ x, y }) ? 'tree' : 'grass'
    return terrain ? terrain.cells[cellAt(level, x, y)] : 'grass'
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      paint(image, col, row, colors[groundAt(left + (col + .5) * tile, top + (row + .5) * tile)])
    }
  }
  for (const point of terrain?.trail ?? []) {
    const nearCol = Math.floor((point.x - left) / tile), nearRow = Math.floor((point.y - top) / tile)
    for (let row = Math.max(0, nearRow - 1); row <= Math.min(rows - 1, nearRow + 1); row++) {
      for (let col = Math.max(0, nearCol - 1); col <= Math.min(cols - 1, nearCol + 1); col++) {
        const x = left + (col + .5) * tile, y = top + (row + .5) * tile
        if (Math.hypot(x - point.x, y - point.y) > trailWidth) continue
        // A road clears the border forest but never hides an obstacle on the battlefield.
        if (!inside(x, y) || walkable(groundAt(x, y))) paint(image, col, row, colors.road)
      }
    }
  }
  cells.ctx.putImageData(image, 0, 0)
  ctx.drawImage(cells.canvas, cx + left, cy + top * projection, cols * tile, rows * tile * projection)
  const moat = fort && moatGeometry(fort, level.buildings[fort.keep])
  if (moat) {
    const banks = [...moat.water.map(bank => ({ ...bank, color: hex(colors.water) })), { ...moat.bridge, color: '#bc7039' }]
    for (const { left, right, top, bottom, color } of banks) {
      box(cx + left, cy + top * projection, right - left, (bottom - top) * projection, color)
    }
  }
  fadeEdges(ctx, level.biome)
  return canvas
}
