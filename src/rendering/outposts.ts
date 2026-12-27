import type { Tower } from '../world.ts'
import { breakTop, crack, paintDamage, paintTowerCollapse, stones, towerFrames } from './damage.ts'
import { pixels } from './pixels.ts'

type Brush = ReturnType<typeof pixels>
export type Outpost = NonNullable<Tower['kind']>
export const outposts = ['barracks', 'workshop', 'arsenal'] as const
export const outpostDamageX = towerFrames * 144
export const badge = { u: outpostDamageX + 3 * 144, size: 20 }
export const arrival = { u: badge.u + badge.size, size: 80, frames: 6 }

const ink = '#292237', gold = '#ffbc38', light = '#fff0bd'
const palette = {
  barracks: ['#ff7842', '#dc3435', '#892338'],
  workshop: ['#74f3af', '#1cab83', '#12615f'],
  arsenal: ['#ce9bff', '#824cc8', '#4b317f'],
}

function emblem({ box, line, oval }: Brush, kind: Outpost) {
  const [shine, color, shade] = palette[kind]
  oval(0, 0, 9, 9, ink)
  oval(0, 0, 7, 7, shade)
  oval(-1, -1, 6, 6, color)
  if (kind === 'barracks') {
    box(-2, -8, 8, 4, '#fa4639')
    box(-1, -8, 6, 1, gold)
    oval(0, 0, 6, 5, ink)
    oval(0, 0, 5, 4, '#bbb8b1')
    box(-4, 0, 9, 6, ink)
    box(-5, 1, 2, 4, '#eab675')
    box(4, 1, 2, 4, '#eab675')
    box(-6, -2, 13, 2, light)
    box(-1, -5, 3, 10, gold)
  } else if (kind === 'workshop') {
    box(-3, -7, 7, 15, '#074843')
    box(-7, -3, 15, 7, '#074843')
    box(-2, -6, 5, 13, shine)
    box(-6, -2, 13, 5, shine)
    box(-2, -6, 4, 11, '#efffce')
    box(-6, -2, 12, 3, '#efffce')
  } else {
    for (const y of [-6, 0]) {
      for (const side of [-1, 1]) {
        line(-1, y + 1, side * 5 - 1, y + 4, ink, 3)
        line(-1, y, side * 5 - 1, y + 3, gold, 3)
        line(0, y, side * 5, y + 3, light, 1)
      }
    }
  }
}

function barracks({ box, oval }: Brush) {
  for (const side of [-1, 1]) {
    const x = side * 17
    box(x - 2, -62, 5, 40, ink)
    box(x, -62, 1, 35, gold)
    oval(x, -63, 3, 3, ink)
    oval(x, -63, 2, 2, gold)
    for (let i = 0; i < 13; i++) {
      const y = -60 + Math.floor(i / 6), cut = Math.max(0, i - 6)
      box(x + side * i, y, 1, 13 - cut, ink)
      box(x + side * i, y + 2, 1, 8 - cut, '#f83b36')
      box(x + side * i, y + 2, 1, 2, gold)
    }
  }
  for (let i = 0; i < 24; i++) {
    const w = 3 + Math.round(i * .96)
    const y = i - 52
    box(-w - 2, y, 2 * w + 5, 3, ink)
    if (i < 2) continue
    box(-w, y, 2 * w + 1, 1, palette.barracks[i % 6 === 5 ? 2 : 1])
    box(-w, y, w, 1, i % 6 === 5 ? '#a31f36' : '#ff5735')
    box(-w, y, 3, 1, gold)
  }
  for (const side of [-1, 1]) {
    const x = side * 16
    box(x - 5, -24, 11, 33, ink)
    box(x - 3, -23, 7, 28, '#a32a39')
    box(x - 3, -22, 4, 21, '#ef4136')
    box(x - 3, -4, 7, 3, gold)
  }
  oval(0, -6, 11, 10, ink)
  box(-11, -6, 23, 16, ink)
  for (let x = -6; x <= 6; x += 4) {
    box(x - 1, -12, 3, 9, '#895151')
    box(x, -12, 1, 10, '#ffc86b')
  }
  box(-10, 7, 21, 2, '#c58e61')
}

function workshop({ box, line }: Brush) {
  box(7, -61, 14, 33, ink)
  for (let i = 0; i < 5; i++) {
    box(9, -57 + i * 5, 10, 4, '#a15a44')
    box(9, -57 + i * 5, i % 2 ? 4 : 7, 4, '#e79454')
  }
  box(5, -64, 18, 8, ink)
  box(7, -62, 14, 4, '#b58a75')
  box(7, -62, 10, 2, light)
  for (let i = 0; i < 5; i++) {
    const w = 17 + 2 * i, y = -52 + 5 * i
    box(-w - 2, y, 2 * w + 5, 9, ink)
    box(-w, y + 2, 2 * w + 1, 5, '#12615f')
    box(-w, y + 2, w + 6, 4, '#1cab83')
    box(-w, y + 2, w + 5, 1, '#74f3af')
    for (let x = -w + 4; x < w; x += 7) box(x, y + 2, 1, 4, '#0f565d')
  }
  for (const side of [-1, 1]) {
    line(16 * side - 2, -21, -2, 2, ink, 5)
    line(16 * side - 1, -21, -1, 2, '#98502f', 3)
  }
  box(-11, -10, 23, 19, ink)
  box(-8, -7, 17, 12, '#a32b25')
  box(-7, -5, 15, 9, '#ff7826')
  box(-6, -2, 13, 6, '#ffda4d')
  for (let x = -6; x <= 6; x += 4) box(x - 1, -7, 2, 12, ink)
  box(-10, 6, 21, 2, '#ffbb6c')
}

function arsenal({ box, line, oval }: Brush) {
  box(-22, -35, 45, 37, ink)
  box(-20, -32, 41, 32, '#4b317f')
  box(-13, -32, 24, 32, '#824cc8')
  for (let x = -24; x <= 16; x += 10) {
    box(x, -42, 9, 12, ink)
    box(x + 2, -40, 5, 8, '#9985ae')
    box(x + 2, -40, 5, 2, '#ebd9ff')
  }
  for (const side of [-1, 1]) {
    const tip = side * 23
    for (let i = 0; i < 7; i++) {
      const x = tip + side * (4 - i / 2)
      box(x - i / 2 - 1, i - 69, i + 3, 2, ink)
      if (i > 1) box(x - i / 2, i - 69, i, 1, light)
    }
    line(tip - 4, -65, -tip - 4, -7, ink, 9)
    line(tip - 2, -63, -tip - 2, -7, '#98a3cf', 5)
    line(tip - 2, -63, -tip - 2, -7, '#fffbe9', 2)
    line(-side * 22 - 2, -23, -side * 10 - 2, -13, ink, 6)
    line(-side * 22 - 1, -22, -side * 10 - 1, -12, gold, 4)
    oval(-tip, -4, 4, 4, ink)
    oval(-tip, -4, 2, 2, gold)
  }
  for (let y = 0; y < 11; y++) {
    const w = 11 - y
    box(-w, y - 10, w * 2 + 1, 1, gold)
    box(1 - w, y - 10, w, 1, '#ffeb98')
  }
}

const paint = { barracks, workshop, arsenal }

export function paintOutposts(brush: Brush, rows: Record<Outpost, number>) {
  const { ctx } = brush
  for (const kind of outposts) {
    const v = rows[kind]
    const tile = pixels(144, 152)
    const { box } = tile
    tile.ctx.translate(72, 115)
    box(-22, -30, 45, 40, ink)
    for (let j = 0; j < 7; j++) {
      for (let x = -20; x < 20; x += 10) {
        box(x, -28 + 5 * j, 9, 4, x >= 10 ? '#977981' : '#d4a47b')
        box(x, -28 + 5 * j, 9, 1, '#ffda99')
      }
    }
    box(-24, 2, 49, 9, ink)
    box(-22, 4, 45, 4, '#a28177')
    box(-22, 4, 29, 3, '#e2c39a')
    box(-22, 4, 43, 1, light)
    paint[kind](tile)
    tile.oval(0, -28, 13, 13, ink)
    tile.oval(0, -28, 11, 11, gold)
    tile.ctx.translate(0, -28)
    emblem(tile, kind)
    ctx.drawImage(tile.canvas, 0, v)
    const damaged = paintDamage(ctx, tile.canvas, outpostDamageX, v, [
      copy => {
        crack(copy, 56, 95, 1)
        stones(copy, 61, 124)
      },
      copy => {
        breakTop(copy, 42, [94, 88, 85, 80])
        stones(copy, 88, 123)
      },
      copy => {
        breakTop(copy, 84, [82, 87, 94, 97])
        breakTop(copy, 52, [92, 95, 89])
        crack(copy, 87, 96, -1)
      },
    ])
    paintTowerCollapse(brush, damaged, v, ['#ab8576', '#d2ae89', ...palette[kind]])
    ctx.save()
    ctx.translate(badge.u + 10, v + 10)
    emblem(brush, kind)
    ctx.restore()
  }

  for (let frame = 0; frame < arrival.frames; frame++) {
    ctx.save()
    ctx.translate(arrival.u + (frame + .5) * arrival.size, rows.barracks + 64)
    ctx.globalAlpha = 1 - frame / arrival.frames
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const x = side * (8 + 4 * i + frame * 2)
        const y = 4 - frame * (4 + i % 3)
        const h = 7 + (i * 13) % 21
        brush.box(x - 2, y - h, 5, h, '#ff5b2388')
        brush.box(x - 1, y - h, 3, h - 2, gold)
        brush.box(x, y - h, 1, h - 3, light)
        brush.box(x - 2, y - h - 4, 5, 2, light)
        brush.box(x - 1, y - h - 6, 3, 6, light)
      }
    }
    ctx.restore()
  }
}
