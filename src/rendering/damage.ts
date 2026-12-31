import { contactInk } from './contact.ts'
import { closeScale as scale } from './unit-sheet.ts'
import { pixels, random } from './pixels.ts'

type Brush = ReturnType<typeof pixels>
type Damage = (tile: Brush) => void

export function damageStage(hp: number, maxHp: number) {
  return Math.min(3, Math.floor(4 * (maxHp - hp) / maxHp))
}

export const towerDamageX = 3 * 144
export const debris = { u: towerDamageX * 2, size: 64, frames: 6 }
export const embers = { u: debris.u + debris.size * debris.frames, size: 32, frames: 4 }

// Accumulate the scars once at atlas creation. The last silhouette also starts the collapse.
export function paintDamage(ctx: OffscreenCanvasRenderingContext2D, source: OffscreenCanvas, u: number, v: number,
  stages: [Damage, Damage, Damage]) {
  const tile = pixels(source.width, source.height)
  tile.ctx.drawImage(source, 0, 0)
  for (const [i, damage] of stages.entries()) {
    damage(tile)
    ctx.drawImage(tile.canvas, u + i * 144, v, 144, 152)
  }
  return tile.canvas
}

export function crack({ ctx, line }: Brush, x: number, y: number, side: number) {
  ctx.save()
  ctx.translate(x * scale, y * scale)
  ctx.scale(side, 1)
  ctx.globalCompositeOperation = 'source-atop'
  const rand = random(101 * x + 47 * y)
  function fissure(start: number, top: number, direction: number, steps: number, width: number) {
    let a = start, b = top
    for (let i = 0; i < steps; i++) {
      const dx = direction + rand(17) - 8, dy = 4 + rand(7)
      const size = Math.ceil(width * (1 - i / steps))
      line(a + side * 2, b, a + dx + side * 2, b + dy, '#efbc7ca8', size + 1)
      line(a, b, a + dx, b + dy, '#301d28', size)
      a += dx
      b += dy
      if (i === 3 && steps > 5) fissure(a, b, dx > 0 ? -6 : 6, 4, 4)
    }
  }
  fissure(0, 0, 0, 12, 9)
  ctx.restore()
}

export function breakTop({ ctx, box }: Brush, left: number, heights: number[]) {
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  const span = 5 * scale
  const rand = random(left + heights.length)
  for (const [i, y] of heights.entries()) {
    const x = (left + i * 5) * scale
    const next = heights[i + 1] ?? y
    for (let j = 0; j < span; j++) {
      const bevel = Math.floor(Math.abs(j - 2 * scale) / 2) + rand(3)
      const top = Math.round((y + (next - y) * j / span) * scale) + bevel
      ctx.clearRect(x + j, 0, 1, top)
      box(x + j, top, 1, 14 - bevel, '#302438')
      box(x + j, top + 3, 1, 9 - bevel, next > y ? '#ae9083' : '#756075')
      if (j > 3 && bevel < 5) box(x + j, top + 3, 1, 5 - bevel, '#edcea3')
    }
  }
  ctx.restore()
}

export function fragment({ box }: Pick<Brush, 'box'>, x: number, y: number, width: number, height: number, color: string) {
  const cut = Math.min(Math.floor(width / 5), Math.floor(height / 2))
  const corner = Math.floor(width * ((x + y) % 2 ? .4 : .6))
  const edge = Math.max(1, Math.round(width / 14))
  const notch = corner + Math.round(cut * Math.sin(x + y))
  for (let i = 0; i < width; i++) {
    const back = Math.abs(width - corner - i), front = Math.abs(corner - i)
    const bevel = Math.max(0, cut - Math.min(i, width - i - 1))
    const split = Math.max(0, cut - Math.abs(i - notch) * 2)
    const top = y + Math.floor(Math.max(cut, back) / 2) + bevel
    const rim = y + Math.floor((width - front) / 2)
    const base = rim + height - bevel
    if (base <= top) continue
    box(x + i, top, 1, base - top, '#322236')
    if (i < edge || i >= width - edge || base <= top + 2 * edge) continue
    box(x + i, top + edge, 1, base - top - 2 * edge, color)
    if (i >= corner || i < cut) box(x + i, rim, 1, height - edge - bevel, '#291b49a0')
    box(x + i, top + edge, 1, Math.max(0, rim - top - edge - split), '#ffe9b695')
    if (i >= cut && i < corner - edge) box(x + i, rim - 1 - split, 1, edge, '#fff1c4')
    if (split) box(x + i, rim - split, 1, split + 1, '#462f4190')
  }
}

export const rubbleContact = { thickness: 1.5 * scale, ink: contactInk }

export function chip(tile: Brush, x: number, y: number) {
  fragment(tile, Math.round(x * scale), Math.round(y * scale), 5 * scale, 3 * scale, '#ae9083')
}

export function stones(tile: Brush, x: number, y: number) {
  const pieces = [[-5, 0, 18, 8], [1, -3, 22, 10], [3, 1, 17, 7], [10, 3, 11, 6], [-12, 4, 13, 5]]
  for (const [dx, dy, w, h] of pieces) fragment(tile, (x + dx) * scale, (y + dy) * scale, w, h, '#ae9083')
}

export const towerFrames = 6
