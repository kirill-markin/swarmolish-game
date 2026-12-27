import { span } from '../fort.ts'
import { projection } from '../world.ts'
import { pixels, random } from './pixels.ts'
import { ring } from './effects.ts'

const ink = '#302638', gold = '#ffcb44', light = '#ffedbf'
const stone = ['#d3b99a', '#ad9185', '#edd2a6', '#c4aa92']
export const wallTile = 64
export const wallY = ring.v + ring.rows * ring.height
export const gateY = wallY + 2 * wallTile
export const rubble = 7
export const wallBase = 4
export const sideBase = Math.round(span * projection) / 2
export const gateHeight = 40 + wallBase

type Brush = ReturnType<typeof pixels>

function masonry({ box, line }: Brush, vertical: boolean, damage: number) {
  const rand = random(728)
  const w = vertical ? 12 : span
  const base = vertical ? sideBase : wallBase
  const left = -w / 2, depth = 2 * base
  box(left - 1, -base - 17, w + 2, depth + 18, ink)
  box(left, -base - 16, w, depth, '#98828a')
  box(left, base - 16, w, 16, '#6d5966')
  for (let j = 0; j < 3; j++) {
    for (let i = -5 * (j % 2); i < w; i += 10) {
      const x = left + Math.max(0, i)
      const width = Math.min(w, i + 9) - Math.max(0, i)
      box(x, base - 15 + j * 5, width, 4, stone[rand(4)])
      box(x, base - 15 + j * 5, width, 1, '#ffe4ae80')
    }
  }
  box(left, base - 3, w, 3, '#54404b99')
  for (let i = 0; i < 3; i++) {
    const x = vertical ? -5 : left + 1 + i * 12
    const y = vertical ? -base + i * 9 - 21 : -base - 21
    box(x - 1, y - 1, 11, 12, ink)
    box(x, y, 9, 10, '#90777c')
    box(x, y, 7, 9, '#d7bb9c')
    box(x, y, 9, 3, light)
    box(x + 1, y + 3, 5, 1, '#f4d395')
  }
  for (let i = 0; i < damage; i++) {
    const x = (i ? 1 : -1) * (vertical ? 2 : 8)
    const y = vertical ? -22 + i * 10 : -16
    line(x, y, x + 3, y + 5, ink, 2)
    line(x + 3, y + 5, x - 2, y + 9, ink, 2)
    line(x - 2, y + 9, x, y + 13, ink, 2)
  }
}

function crumble({ box, oval, ctx }: Brush, vertical: boolean, frame: number) {
  const rand = random(133)
  const t = (frame - 2) / (rubble - 2)
  oval(0, 0, vertical ? 8 : 19, vertical ? 13 : 6, '#55373366')
  for (let i = 0; i < 23; i++) {
    const x = (rand(31) - 15) * (vertical ? 0.4 : 1)
    const y = (rand(21) - 10) * (vertical ? 1 : 0.4)
    const lift = (i % 3 ? 0 : 14 + rand(12)) * 4 * t * (1 - t)
    box(x - 2, y - lift - 2, 6, 5, '#503e49')
    box(x - 1, y - lift - 1, 4, 3, stone[rand(4)])
    box(x - 1, y - lift - 1, 3, 1, light)
  }
  ctx.globalAlpha = 1 - t
  for (let i = 0; i < 10; i++) {
    const x = (rand(37) - 18) * (0.6 + t)
    const y = 2 - t * (8 + rand(23))
    oval(Math.round(x), Math.round(y), 6, 5, '#be895d')
    oval(Math.round(x), Math.round(y) - 3, 6, 5, '#ffe2a0')
  }
}

export function paintRamparts(brush: Brush) {
  const { ctx, box } = brush
  for (const vertical of [false, true]) {
    for (let frame = 0; frame <= rubble; frame++) {
      ctx.save()
      ctx.translate(frame * wallTile + 32, wallY + Number(vertical) * wallTile + 40)
      if (frame < 3) masonry(brush, vertical, frame)
      else crumble(brush, vertical, frame)
      ctx.restore()
    }
  }
  for (const side of [-1, 1]) {
    const x = 32 + side * (span / 2 + 5)
    box(x - 5, gateY + 14, 11, 29, ink)
    box(x - 3, gateY + 15, 7, 25, '#86452f')
    box(x - 3, gateY + 15, 2, 25, '#db8640')
    for (const y of [16, 33]) box(x - 4, gateY + y, 9, 3, gold)
    box(x - 1, gateY + 2, 3, 15, ink)
    box(x, gateY + 1, 1, 14, gold)
    for (let i = 0; i < 13; i++) {
      box(x - i * side, gateY + 3, 1, 11 - Math.floor(i / 2), '#8e2239')
      box(x - i * side, gateY + 3, 1, 8 - Math.floor(i / 2), '#f14236')
      box(x - i * side, gateY + 3, 1, 1, '#ff8753')
    }
  }
  for (let j = 0; j < 3; j++) {
    for (let i = -7; i <= 7; i++) {
      const y = gateY + 45 + j * 6 + Math.floor(Math.abs(i) / 2)
      box(32 + i, y + 1, 1, 3, '#885634')
      box(32 + i, y, 1, 2, light)
    }
  }
  box(72, gateY, 26, 5, ink)
  box(72, gateY + 6, 24, 3, '#ffb52e')
}
