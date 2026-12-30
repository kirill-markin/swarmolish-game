import { bottomRows, contactInk, contactStrip } from './contact.ts'
import { siteRecipes, type SiteRecipe } from '../content/building-art.ts'
import { closeScale as scale } from './unit-sheet.ts'
import { castX, castY, shadowInk } from './lighting.ts'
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
  for (const [offset, color] of [[4 * side, '#ffe4ae'], [0, '#302438']] as const) {
    line(offset, 0, offset + 24, 28, color, 8)
    line(offset + 24, 28, offset + 5, 48, color, 9)
    line(offset + 5, 48, offset + 18, 74, color, 6)
    line(offset + 18, 74, offset + 13, 88, color, 3)
    line(offset + 5, 48, offset - 24, 60, color, 4)
    line(offset + 16, 16, offset + 32, 13, color, 3)
  }
  ctx.restore()
}

export function breakTop({ ctx, box }: Brush, left: number, heights: number[]) {
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  const span = 5 * scale
  for (const [i, y] of heights.entries()) {
    const x = (left + i * 5) * scale
    const next = heights[i + 1] ?? y
    for (let j = 0; j < span; j++) {
      const bevel = Math.floor(Math.abs(j - 2 * scale) / 2)
      const top = Math.round((y + (next - y) * j / span) * scale) + bevel
      ctx.clearRect(x + j, 0, 1, top)
      box(x + j, top, 1, 16 - bevel, '#302438')
      box(x + j, top + 4, 1, 9 - bevel, next > y ? '#ae9083' : '#756075')
      if (j > 2) box(x + j, top + 4, 1, 6 - bevel, '#edcea3')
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

export type Block = { x: number, y: number, w: number, h: number, color: string }

export const rubbleContact = { thickness: 1.5 * scale, ink: contactInk }

export function rubble(brush: Brush, blocks: Block[]) {
  const { ctx } = brush
  // Union each footprint and its down-right projection before applying opacity.
  ctx.beginPath()
  for (const { x, y, w, h } of blocks) {
    const r = Math.round(w / 4)
    for (let j = -r; j <= r; j++) {
      const dx = (r - Math.abs(j)) * 2
      ctx.rect(x + r * 2 - dx, y + h + r + j, 2 * dx + castX(h), 1 + castY(h))
    }
  }
  for (const { x, y, w, h, color } of blocks) fragment(brush, x, y, w, h, color)
  const rows = bottomRows(brush.canvas)
  ctx.save()
  ctx.globalCompositeOperation = 'destination-over'
  ctx.fillStyle = shadowInk + '66'
  ctx.fill()
  ctx.restore()
  contactStrip(ctx, rows, 0, 0, rubbleContact, () => true)
}

export function chip(tile: Brush, x: number, y: number) {
  fragment(tile, Math.round(x * scale), Math.round(y * scale), 5 * scale, 3 * scale, '#ae9083')
}

export function stones(tile: Brush, x: number, y: number) {
  const pieces = [[-5, 0, 18, 8], [1, -3, 22, 10], [3, 1, 17, 7], [10, 3, 11, 6], [-12, 4, 13, 5]]
  for (const [dx, dy, w, h] of pieces) fragment(tile, (x + dx) * scale, (y + dy) * scale, w, h, '#ae9083')
}

export const towerFrames = 6

export function paintTowerCollapse(brush: Brush, damaged: OffscreenCanvas, v: number, stone: readonly string[],
  spread: number, kind: SiteRecipe, wreckage?: (brush: Brush) => void) {
  const { ctx, oval } = brush
  const pile = pixels(damaged.width, damaged.height)
  pile.ctx.translate(72 * scale, 115 * scale)
  const scatter = random(232 + siteRecipes.indexOf(kind))
  const blocks: Block[] = []
  for (let j = 0; j < 32 * spread * spread; j++) {
    const w = 14 + scatter(25), h = 6 + scatter(Math.floor(w / 3))
    const x = Math.round((scatter(40 * scale) - 20 * scale) * spread - w / 2)
    const y = Math.round((scatter(16 * scale) - 8 * scale) * spread - h)
    blocks.push({ x, y, w, h, color: stone[scatter(stone.length)] })
  }
  for (let j = 0; j < 18 * spread; j++) {
    const x = Math.round((scatter(48 * scale) - 24 * scale) * spread)
    const y = Math.round((scatter(19 * scale) - 9 * scale) * spread)
    blocks.push({ x, y, w: 6 + scatter(8), h: 3 + scatter(4), color: stone[scatter(stone.length)] })
  }
  rubble(pile, blocks.sort((a, b) => a.y + a.h - b.y - b.h))
  wreckage?.(pile)
  for (let frame = 1; frame < towerFrames; frame++) {
    ctx.save()
    ctx.translate(frame * 144 + 72, v + 115)
    ctx.scale(1 / scale, 1 / scale)
    ctx.beginPath()
    ctx.rect(-72 * scale, -115 * scale, damaged.width, damaged.height)
    ctx.clip()
    ctx.drawImage(pile.canvas, -72 * scale, -115 * scale)
    const drop = frame * frame * 6
    if (drop < 85) ctx.drawImage(damaged, 0, 0, damaged.width, (127 - drop) * scale,
      -72 * scale, (-115 + drop) * scale, damaged.width, (127 - drop) * scale)
    const rand = random(232)
    const t = frame / (towerFrames - 1)
    ctx.globalAlpha = Math.min(1, (1 - t) * 2)
    for (let j = 0; j < 16; j++) {
      const x = (rand(52) - 26) * (.6 + t) * spread * scale, y = (6 - rand(10) - frame * rand(10)) * scale
      oval(x, y, 9 * scale, 8 * scale, '#b37151')
      oval(x, y - 3 * scale, 9 * scale, 7 * scale, frame < 3 ? '#ffec9b' : '#f6d79d')
    }
    for (let j = 0; j < 15; j++) {
      const x = (rand(110) - 55) * (.2 + t)
      chip(brush, x, 6 - (27 + rand(31)) * 4 * t * (1 - t))
    }
    ctx.restore()
  }
}
