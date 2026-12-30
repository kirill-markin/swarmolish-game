import { closeScale } from './unit-sheet.ts'
import { shadowInk } from './lighting.ts'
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
  tile.ctx.scale(closeScale, closeScale)
  for (const [i, damage] of stages.entries()) {
    damage(tile)
    ctx.drawImage(tile.canvas, u + i * 144, v, 144, 152)
  }
  return tile.canvas
}

export function crack({ ctx, line }: Brush, x: number, y: number, side: number) {
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  for (const [offset, color] of [[2, '#ffe4ae'], [0, '#302438']] as const) {
    const start = x + offset
    line(start, y, start + side * 6, y + 7, color, 3)
    line(start + side * 6, y + 7, start + side, y + 12, color, 3)
    line(start + side, y + 12, start + side * 5, y + 22, color, 2)
    line(start + side, y + 12, start - side * 6, y + 15, color, 2)
  }
  ctx.restore()
}

export function breakTop({ ctx, box }: Brush, left: number, heights: number[]) {
  for (const [i, y] of heights.entries()) {
    const x = left + i * 5
    ctx.clearRect(x, 0, 5, y)
    ctx.save()
    ctx.globalCompositeOperation = 'source-atop'
    box(x, y, 5, 6, '#302438')
    box(x, y + 2, 4, 3, '#917679')
    box(x, y + 2, 4, 1, '#edcea3')
    ctx.restore()
  }
}

export function fragment({ box }: Pick<Brush, 'box'>, x: number, y: number, width: number, height: number, color: string) {
  const half = Math.floor(width / 2)
  for (let i = -half; i <= half; i++) {
    const slope = Math.floor(Math.abs(i) / 2)
    const cap = Math.max(1, half - 2 * slope)
    const top = y + slope - 1
    box(x + i + half, top - 1, 1, cap + height + 1, '#322236')
    box(x + i + half, top, 1, cap, '#f4cca0')
    box(x + i + half, top + cap, 1, height - 1, i < 0 ? color : '#665069')
  }
}

export function chip(tile: Brush, x: number, y: number) {
  fragment(tile, x, y, 5, 3, '#ae9083')
}

export function stones(tile: Brush, x: number, y: number) {
  for (const [dx, dy] of [[-5, 0], [1, -3], [3, 1], [10, 3], [-12, 4]]) chip(tile, x + dx, y + dy)
}

export const towerFrames = 6

export function paintTowerCollapse(brush: Brush, damaged: OffscreenCanvas, v: number, stone: readonly string[],
  spread: number, wreckage?: (brush: Brush) => void) {
  const { ctx, oval } = brush
  for (let frame = 1; frame < towerFrames; frame++) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(frame * 144, v, 144, 152)
    ctx.clip()
    ctx.translate(frame * 144 + 72, v + 115)
    const rand = random(232)
    oval(3, 2, Math.round(26 * spread), Math.round(13 * spread), shadowInk + '66')
    for (let j = 0; j < 32 * spread * spread; j++) {
      const x = Math.round((rand(40) - 20) * spread), y = Math.round((rand(16) - 9) * spread)
      fragment(brush, x, y, 7, 4, stone[rand(stone.length)])
    }
    wreckage?.(brush)
    const drop = frame * frame * 6
    if (drop < 85) ctx.drawImage(damaged, 0, 0, 144 * closeScale, (127 - drop) * closeScale, -72, -115 + drop, 144, 127 - drop)
    const t = frame / (towerFrames - 1)
    ctx.globalAlpha = Math.min(1, (1 - t) * 2)
    for (let j = 0; j < 16; j++) {
      const x = (rand(52) - 26) * (.6 + t) * spread, y = 6 - rand(10) - frame * rand(10)
      oval(x, y, 9, 8, '#b37151')
      oval(x, y - 3, 9, 7, frame < 3 ? '#ffec9b' : '#f6d79d')
    }
    for (let j = 0; j < 15; j++) {
      const x = (rand(110) - 55) * (.2 + t)
      chip(brush, x, 6 - (27 + rand(31)) * 4 * t * (1 - t))
    }
    ctx.restore()
  }
}

export function paintDamageEffects(brush: Brush, v: number) {
  const { ctx, oval, box, line } = brush
  for (let frame = 0; frame < debris.frames; frame++) {
    const t = frame / debris.frames
    const rand = random(610)
    ctx.save()
    ctx.translate(debris.u + (frame + .5) * debris.size, v + 28)
    ctx.globalAlpha = 1 - t
    for (let i = 0; i < 7; i++) {
      const x = (rand(37) - 18) * (.3 + t), y = -rand(16) * t
      const r = 3 + Math.round(5 * Math.sin(t * Math.PI))
      oval(x, y, r, r, '#ac7657')
      oval(x, y - 2, r, r - 1, '#ffdc9b')
    }
    ctx.globalAlpha = Math.min(1, (1 - t) * 3)
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * (3 + 11 * t)
      const y = 36 * t * t - (8 + rand(12)) * 4 * t * (1 - t)
      chip(brush, x, y)
    }
    ctx.restore()
  }

  for (let frame = 0; frame < embers.frames; frame++) {
    const x = embers.u + frame * embers.size + 16
    for (let i = 0; i < 3; i++) {
      const age = (frame + i * 4) % 12
      const dx = x + Math.round(age * .6)
      oval(dx, v + 20 - age, 4 + i, 4 + i, '#47374688')
      box(dx - 6, v + 16 - age, 2, 2, '#ff782d')
    }
    for (const dx of [-5, 1, 5]) {
      const tip = v + 13 + (frame * 3 + dx + 6) % 7
      line(x + dx - 2, v + 25, x + dx, tip, '#ba3227', 5)
      line(x + dx - 1, v + 25, x + dx, tip + 3, '#ff8729', 3)
    }
    oval(x, v + 26, 6, 2, '#ffc743')
  }
}
