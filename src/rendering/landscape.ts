import { needles } from './inferno.ts'
import { center } from '../terrain.ts'
import { projection, type Level } from '../world.ts'
import type { HillColumn } from './relief.ts'
import type { Grain } from './contour.ts'
import { ridge, ridgeHeight } from './ridge.ts'
import { abilityY } from './sheet.ts'
import { blast } from './abilities.ts'
import { castX, castY, shadowInk } from './lighting.ts'
import { random, type pixels } from './pixels.ts'

type Ink = ReturnType<typeof pixels>
type Roll = ReturnType<typeof random>

function tree({ box, oval }: Ink, x: number, y: number, r: number, roll: Roll) {
  const greens = roll(3) ? ['#173d38', '#22513b', '#347039', '#528e39', '#81ad3c', '#afcf51']
    : ['#173942', '#1d5147', '#266a4b', '#368357', '#5aa354', '#97c864']
  box(x - 3, y - 10, 6, 12, '#432e2b')
  box(x - 2, y - 8, 2, 9, '#93603a')
  oval(x, y - r - 3, r, r, greens[0])
  for (const [dx, dy] of [[4, 1], [-4, 1], [1, -3], [-2, -6]]) {
    const cx = x + Math.round(dx * r / 10), cy = y - r - 4 + Math.round(dy * r / 10)
    const s = Math.round(r * 0.62)
    oval(cx, cy, s + 1, s + 1, greens[0])
    oval(cx, cy, s, s, greens[1])
    oval(cx - 1, cy - 2, s - 1, s - 2, greens[2])
    for (let k = 0; k < r * 2; k++) {
      const px = roll(s * 2) - s, py = roll(s * 2) - s
      if (px * px + py * py >= (s - 1) ** 2) continue
      box(cx + px - 2, cy + py - 2, 2 + roll(3), 2, greens[(py + px < 0 ? 3 : 1) + roll(3)])
    }
  }
}

export const landscapeY = abilityY + blast.size
export const forestFade = 110
const treeTile = { width: 40, top: 44, height: 46 }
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
    tree(brush, x, y, radius, roll)
    needles(brush, x, y + treeTile.height, radius, lava)
  }
}

export function paintLandscape(brush: Ink, level: Level, roll: Roll, noise: Grain, columns: HillColumn[]) {
  const { canvas, ctx } = brush
  const { width, height, terrain } = level
  const cx = canvas.width / 2, cy = canvas.height / 2
  const landmarks: Landmark[] = []
  const inferno = level.biome === 'inferno'
  const edge = inferno ? '#231727' : '#173938'
  const v = landscapeY + (inferno ? treeTile.height : 0)
  function plant(x: number, y: number, radius: number) {
    const { u } = trees[(radius - 8) * variants + roll(variants)]
    brush.oval(x + castX(radius), y + castY(radius), radius + 2, Math.ceil(radius / 2), shadowInk + '61')
    landmarks.push({ x: x - cx, y: y - cy, u, v, ...treeTile })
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
      plant(cx + p.x, cy + Math.round(p.y * projection), 8 + roll(5))
    })
  }
  // Fade the impassable forest out to the page color on very tall or wide screens.
  for (let y = -cy; y < cy + 20; y += 12) {
    for (let x = -cx; x < cx; x += 16) {
      const depth = Math.max(Math.abs(x) - width / 2, Math.abs(y) - height * projection / 2)
      if (depth < 8) continue
      plant(cx + x + roll(7) - 3, cy + y + roll(6), 11 + roll(7))
    }
  }
  ctx.restore()
  for (const [dx, dy] of [[cx, 0], [-cx, 0], [0, cy], [0, -cy]]) {
    const fade = ctx.createLinearGradient(cx, cy, cx + dx, cy + dy)
    fade.addColorStop(1 - forestFade / Math.abs(dx || dy), edge + '00')
    fade.addColorStop(1, edge)
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  return { landmarks, edge, mountains: range?.canvas }
}
