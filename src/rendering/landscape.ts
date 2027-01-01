import type { Ornament } from '../content/ornaments.ts'
import { paintSculpture } from './sculptures.ts'
import { basaltGrove } from './basalt.ts'
import { needles } from './inferno.ts'
import { paintOak, paintPine } from './foliage.ts'
import { center, tile, vergeDepth, vergeWidth } from '../terrain.ts'
import { woodland } from '../generation/woodland.ts'
import { biomeFor } from '../content/biomes.ts'
import { projection, type Level } from '../world.ts'
import type { HillColumn } from './relief.ts'
import type { Grain } from './contour.ts'
import { ridge } from './ridge.ts'
import { canopyTile, fadeEdges, obstacleRow, ridgeHeight, ridgeX, sculptureCount, sculptureTile, treeTile, treeVariants, treeWidth } from './landscape-layout.ts'
import { shadowInk } from './lighting.ts'
import { random, type pixels } from './pixels.ts'

export { landscapeHeight, ridgeX, treeTile } from './landscape-layout.ts'

export const pineRow = 2 * treeTile.height + 6
export const basaltRow = pineRow + treeTile.height

type Ink = ReturnType<typeof pixels>

export const canopyRadii = [21, 27, 34, 41]
const canopyFrames = canopyRadii.length * treeVariants
export const canopyWidth = 3 * canopyFrames * canopyTile.width

export type GroveKind = Ornament['species'] | 'basalt'

export function treeFrame(kind: GroveKind, variant: number, growth: number) {
  if (kind === 'sculpture') return { ...sculptureTile, u: treeWidth + variant * sculptureTile.width, v: basaltRow }
  const species = kind === 'basalt' ? 2 : kind === 'pine' ? 1 : 0
  if (!growth) return { ...treeTile, u: variant * treeTile.width, v: [0, pineRow, basaltRow][species] }
  const index = species * canopyFrames + (growth - 1) * treeVariants + variant % treeVariants
  return { ...canopyTile, u: index * canopyTile.width, v: ridgeHeight }
}

export const trees = Array.from({ length: treeWidth / treeTile.width }, (_, i) => ({
  u: i * treeTile.width, radius: 8 + Math.floor(i / treeVariants),
}))

type Landmark = { x: number, y: number, u: number, v: number, width: number, top: number, height: number }

export function paintSculptures(brush: Ink, left: number, top: number, scale: number) {
  for (let i = 0; i < sculptureCount; i++) {
    paintSculpture(brush, left + (i + .5) * sculptureTile.width * scale, top + sculptureTile.top * scale, i, scale)
  }
}

export function paintLandmarks(brush: Ink, row: number) {
  paintSculptures(brush, treeWidth, row + basaltRow, 1)
  const roll = random(87)
  const lava = random(63)
  for (const { u, radius } of trees) {
    const x = u + treeTile.width / 2, y = row + treeTile.top
    const variant = u / treeTile.width % treeVariants
    paintOak(brush, x, y, radius, roll, treeTile.width, treeTile.top)
    needles(brush, x, y + treeTile.height, radius, lava)
    basaltGrove(brush, x, y + basaltRow, radius, variant, 1)
    paintPine(brush, x, y + pineRow, Math.min(15, radius + 1), variant - 1, treeTile.width, treeTile.top)
  }
  const y = row + ridgeHeight + canopyTile.top
  for (let i = 0; i < canopyFrames; i++) {
    const radius = canopyRadii[Math.floor(i / treeVariants)]
    const x = (i + .5) * canopyTile.width
    const stride = canopyFrames * canopyTile.width
    paintOak(brush, x, y, radius, roll, canopyTile.width, canopyTile.top)
    paintPine(brush, x + stride, y, radius, i % treeVariants - 1, canopyTile.width, canopyTile.top)
    basaltGrove(brush, x + 2 * stride, y, radius, i % treeVariants, 1)
  }
}

export function paintLandscape(brush: Ink, level: Level, noise: Grain, columns: HillColumn[],
  distance: (x: number, y: number) => number, shadows: Record<string, number[]>) {
  const { canvas, ctx } = brush
  const { width, height, terrain } = level
  const cx = canvas.width / 2, cy = canvas.height / 2
  const landmarks: Landmark[] = []
  const { landscape } = biomeFor(level.biome)
  const v = obstacleRow(level.biome)
  function plant(x: number, y: number) {
    const roll = random(level.seed ^ Math.imul(x, 73856093) ^ Math.imul(y, 19349663))
    const depth = Math.max(Math.abs(x) - width / 2, Math.abs(y) - height / 2)
    const radius = 8 + roll(6) + Math.max(0, Math.min(4, Math.floor((depth + 18) / 18)))
    const { u } = trees[(radius - 8) * treeVariants + roll(treeVariants)]
    const px = x + roll(5) - 2, py = Math.round(y * projection) + roll(3) - 1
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
  const range = terrain && ridge(level, brush, noise, ridgeX)
  if (range) landmarks.push(...range.columns.map(column => ({ ...column, v: 0 })))
  const firstTree = landmarks.length
  if (terrain) {
    terrain.cells.forEach((kind, i) => {
      if (kind !== landscape.wooded) return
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
  ctx.fillStyle = shadowInk + '50'
  // Fill the union once, then deepen only the contacts regardless of overlap.
  for (const strength of [1, 2]) {
    ctx.beginPath()
    for (let t = firstTree; t < landmarks.length; t++) {
      const { x, y, u } = landmarks[t]
      const runs = shadows[v + ',' + u]
      for (let i = 0; i < runs.length; i += 4) {
        if (runs[i + 3] >= strength) ctx.rect(cx + x + runs[i + 1], cy + y + runs[i], runs[i + 2] - runs[i + 1], 1)
      }
    }
    ctx.fill()
  }
  ctx.restore()
  fadeEdges(ctx, level.biome)
  return { landmarks, mountains: range?.canvas }
}
