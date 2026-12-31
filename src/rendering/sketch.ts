import { biomeFor, type Biome } from '../content/biomes.ts'
import { grounds } from '../content/ground.ts'
import { settlementMoat } from '../city-moat.ts'
import { worldPoint } from '../fort.ts'
import { woodland } from '../generation/woodland.ts'
import { cellAt, tile, trailWidth, walkable, type Ground } from '../terrain.ts'
import { projection, type Level } from '../world.ts'
import { paint } from './contour.ts'
import { fadeEdges, groundCenter } from './landscape-layout.ts'
import { pixels } from './pixels.ts'

const hex = (color: number) => '#' + color.toString(16).padStart(6, '0')
export const grassColor = (biome: Biome) => hex(biomeFor(biome).sketch.lowland)

// The ground to play on while the worker paints. One flat color per terrain cell.
export function sketch(level: Level): OffscreenCanvas {
  const { width, height, terrain, fort } = level
  const { sketch: colors, landscape: { lowland, wooded: obstacle } } = biomeFor(level.biome)
  const { cx, cy } = groundCenter(level)
  const { canvas, ctx } = pixels(2 * cx, 2 * cy)
  const left = -width / 2 - Math.ceil((cx - width / 2) / tile) * tile
  const top = -height / 2 - Math.ceil((cy / projection - height / 2) / tile) * tile
  const cells = pixels(Math.ceil(-2 * left / tile), Math.ceil(-2 * top / tile))
  const { width: cols, height: rows } = cells.canvas
  const image = cells.ctx.createImageData(cols, rows)
  const wooded = woodland(level)
  const inside = (x: number, y: number) => Math.abs(x) < width / 2 && Math.abs(y) < height / 2
  const groundAt = (x: number, y: number): Ground => {
    if (!inside(x, y)) return wooded({ x, y }) ? obstacle : lowland
    return terrain ? terrain.cells[cellAt(level, x, y)] : lowland
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell = groundAt(left + (col + .5) * tile, top + (row + .5) * tile)
      paint(image, col, row, colors[grounds[cell].sketch])
    }
  }
  const footpath = level.version >= 18 && level.number === 1 && terrain?.world
  const trail = terrain?.trail ?? []
  for (const point of footpath ? [] : trail) {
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
  if (footpath) {
    ctx.fillStyle = hex(colors.road)
    for (const { x, y } of trail) {
      ctx.fillRect(cx + Math.round(x) - 5, cy + Math.round(y * projection) - 3, 10, 7)
    }
  }
  for (let moat = fort && settlementMoat(fort, level.buildings[fort.keep], level.cityWall); moat; moat = moat.inner) {
    if (moat.belt) {
      ctx.beginPath()
      for (const polygon of [moat.belt.outer, moat.belt.inner]) {
        ctx.moveTo(cx + polygon[0].x, cy + polygon[0].y * projection)
        for (const p of polygon) ctx.lineTo(cx + p.x, cy + p.y * projection)
        ctx.closePath()
      }
      ctx.fillStyle = hex(colors.liquid)
      ctx.fill('evenodd')
      ctx.fillStyle = '#bc7039'
      for (const bridge of moat.belt.bridges) {
        ctx.beginPath()
        for (const p of bridge) ctx.lineTo(cx + p.x, cy + p.y * projection)
        ctx.fill()
      }
    }
    const banks = [...moat.water.map(bank => ({ ...bank, color: hex(colors.liquid) })), { ...moat.deck, color: '#bc7039' }]
    for (const { left, right, top, bottom, color } of banks) {
      ctx.fillStyle = color
      ctx.beginPath()
      for (const [u, v] of [[left, top], [right, top], [right, bottom], [left, bottom]]) {
        const point = worldPoint(moat.center, u, v, moat.geometry)
        ctx.lineTo(cx + point.x, cy + point.y * projection)
      }
      ctx.fill()
    }
  }
  if (!terrain?.world) fadeEdges(ctx, level.biome)
  return canvas
}
