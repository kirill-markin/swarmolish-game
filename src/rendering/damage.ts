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
export function paintDamage(ctx: CanvasRenderingContext2D, source: HTMLCanvasElement, u: number, v: number,
  stages: [Damage, Damage, Damage]) {
  const tile = pixels(source.width, source.height)
  tile.ctx.drawImage(source, 0, 0)
  for (const [i, damage] of stages.entries()) {
    damage(tile)
    ctx.drawImage(tile.canvas, u + i * source.width, v)
  }
  return tile.canvas
}

export function crack({ line }: Brush, x: number, y: number, side: number) {
  for (const [offset, color] of [[2, '#ffe4ae'], [0, '#302438']] as const) {
    const start = x + offset
    line(start, y, start + side * 6, y + 7, color, 3)
    line(start + side * 6, y + 7, start + side, y + 12, color, 3)
    line(start + side, y + 12, start + side * 5, y + 22, color, 2)
    line(start + side, y + 12, start - side * 6, y + 15, color, 2)
  }
}

export function breakTop({ ctx, box }: Brush, left: number, heights: number[]) {
  for (const [i, y] of heights.entries()) {
    const x = left + i * 5
    ctx.clearRect(x, 0, 5, y)
    box(x, y, 5, 6, '#302438')
    box(x, y + 2, 4, 3, '#917679')
    box(x, y + 2, 4, 1, '#edcea3')
  }
}

export function chip({ box }: Brush, x: number, y: number) {
  box(x - 1, y - 1, 7, 5, '#392c3f')
  box(x, y, 5, 3, '#ae9083')
  box(x, y, 4, 1, '#ffe0a6')
}

export function stones(tile: Brush, x: number, y: number) {
  for (const [dx, dy] of [[-5, 0], [1, -3], [3, 1], [10, 3], [-12, 4]]) chip(tile, x + dx, y + dy)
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
