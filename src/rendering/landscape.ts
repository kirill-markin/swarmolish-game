import { needles } from './inferno.ts'
import { paintOak } from './foliage.ts'
import { center, tile, vergeDepth, vergeWidth } from '../terrain.ts'
import { woodland } from '../generation/woodland.ts'
import type { Biome } from '../content/races.ts'
import { projection, type Level } from '../world.ts'
import type { HillColumn } from './relief.ts'
import type { Grain } from './contour.ts'
import { ridge, ridgeHeight } from './ridge.ts'
import { abilityY } from './sheet.ts'
import { blast } from './abilities.ts'
import { castX, castY, shadowInk } from './lighting.ts'
import { random, type pixels } from './pixels.ts'

type Ink = ReturnType<typeof pixels>

export const landscapeY = abilityY + blast.size
export const forestFade = 110
export const forestEdge: Record<Biome, string> = { grassland: '#173938', inferno: '#231727' }
export const treeTile = { width: 40, top: 44, height: 46 }
export const landscapeHeight = ridgeHeight
const variants = 3
const trees = Array.from({ length: 10 * variants }, (_, i) => ({
  u: i * treeTile.width, radius: 8 + Math.floor(i / variants),
}))
export const ridgeX = trees.length * treeTile.width
type Landmark = { x: number, y: number, u: number, v: number, width: number, top: number, height: number }

export function paintLandmarks(brush: Ink) {
  const roll = random(87)
  const lava = random(63)
  for (const { u, radius } of trees) {
    const x = u + treeTile.width / 2, y = landscapeY + treeTile.top
    paintOak(brush, x, y, radius, roll, treeTile.width, treeTile.top)
    needles(brush, x, y + treeTile.height, radius, lava)
  }
}

// The painted ground reaches past the battlefield on every side, with the battlefield in the middle.
export function groundCenter({ width, height }: Level) {
  return { cx: Math.ceil(width / 2) + 128, cy: Math.ceil(height * projection / 2) + 128 }
}

export function fadeEdges(ctx: OffscreenCanvasRenderingContext2D, biome: Biome) {
  const { width, height } = ctx.canvas
  const cx = width / 2, cy = height / 2
  const edge = forestEdge[biome]
  for (const [dx, dy] of [[cx, 0], [-cx, 0], [0, cy], [0, -cy]]) {
    const fade = ctx.createLinearGradient(cx, cy, cx + dx, cy + dy)
    fade.addColorStop(1 - forestFade / Math.abs(dx || dy), edge + '00')
    fade.addColorStop(1, edge)
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, width, height)
  }
}

export function paintLandscape(brush: Ink, level: Level, noise: Grain, columns: HillColumn[], distance: (x: number, y: number) => number) {
  const { canvas, ctx } = brush
  const { width, height, terrain } = level
  const cx = canvas.width / 2, cy = canvas.height / 2
  const landmarks: Landmark[] = []
  const inferno = level.biome === 'inferno'
  const v = landscapeY + (inferno ? treeTile.height : 0)
  function plant(x: number, y: number) {
    const roll = random(level.seed ^ Math.imul(x, 73856093) ^ Math.imul(y, 19349663))
    const depth = Math.max(Math.abs(x) - width / 2, Math.abs(y) - height / 2)
    const radius = 8 + roll(6) + Math.max(0, Math.min(4, Math.floor((depth + 18) / 18)))
    const { u } = trees[(radius - 8) * variants + roll(variants)]
    const px = x + roll(5) - 2, py = Math.round(y * projection) + roll(3) - 1
    brush.oval(cx + px + castX(radius), cy + py + castY(radius), radius + 2, Math.ceil(radius / 2), shadowInk + '61')
    landmarks.push({ x: px, y: py, u, v, ...treeTile })
  }
  // Scenery shadows belong on the low ground, including those of the border forest.
  ctx.save()
  if (columns.length) {
    ctx.beginPath()
    ctx.rect(0, 0, canvas.width, canvas.height)
    for (const { x, top, bottom } of columns) ctx.rect(cx + x, cy + top, 1, bottom - top)
    ctx.clip('evenodd')
  }
  let range: ReturnType<typeof ridge>
  if (terrain) {
    range = ridge(level, brush, noise, ridgeX)
    if (range) landmarks.push(...range.columns.map(column => ({ ...column, v: landscapeY })))
    terrain.cells.forEach((kind, i) => {
      if (kind !== 'tree') return
      const p = center(level, i)
      plant(p.x, p.y)
    })
  }
  const wooded = woodland(level)
  const top = -height / 2 - Math.ceil((cy / projection - height / 2) / tile) * tile
  const left = -width / 2 - Math.ceil((cx - width / 2) / tile) * tile
  for (let y = top + tile / 2; y * projection < cy + 40; y += tile) {
    for (let x = left + tile / 2; x < cx + 20; x += tile) {
      if (Math.abs(x) < width / 2 && Math.abs(y) < height / 2) continue
      if (!wooded({ x, y })) continue
      if ([0, vergeDepth / 2, vergeDepth].some(d => distance(x, y - d) < vergeWidth)) continue
      plant(x, y)
    }
  }
  ctx.restore()
  fadeEdges(ctx, level.biome)
  return { landmarks, mountains: range?.canvas }
}
