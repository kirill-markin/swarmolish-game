import { bombard } from '../content/bombard.ts'
import { projection } from '../world.ts'
import { arrowSize, arrowY } from './archer.ts'
import { breakTop, chip, crack, paintDamage, stones, towerDamageX } from './damage.ts'
import { pixels, random } from './pixels.ts'

export const towerY = arrowY + arrowSize
export const towerFrames = 6
export const shellX = towerFrames * 144
export const reach = { u: shellX + 24, size: 2 * bombard.range + 6 }

export function paintBombard(brush: ReturnType<typeof pixels>, damageY: number) {
  const { ctx, oval, box } = brush
  const tile = pixels(144, 152)
  const ink = '#292237', gold = '#ffbb3c', light = '#ffedbf'
  const stone = ['#b49284', '#e3c69d', '#cfad8f', '#edd2a6']
  const roll = random(211)
  tile.ctx.translate(72, 115)
  tile.box(-19, -36, 38, 45, ink)
  for (let j = 0; j < 8; j++) {
    for (let x = -17 - j % 2 * 5; x < 17; x += 10) {
      const left = Math.max(-17, x)
      const w = Math.min(17, x + 9) - left
      tile.box(left, -34 + j * 5, w, 4, x >= 7 ? '#887282' : stone[roll(4)])
      tile.box(left, -34 + j * 5, w, 1, '#fff3ce66')
    }
  }
  for (const y of [-36, 4]) {
    tile.box(-22, y, 44, 8, ink)
    tile.box(-20, y + 1, 40, 4, '#a28b86')
    tile.box(-20, y + 1, 27, 4, '#e3c69d')
    tile.box(-20, y + 1, 39, 1, light)
  }
  for (let x = -7; x <= 7; x++) {
    tile.box(x, -31, 1, 29 - Math.abs(x), ink)
    if (Math.abs(x) < 7) tile.box(x, -31, 1, 27 - Math.abs(x), x < 3 ? '#e33539' : '#952436')
  }
  tile.oval(0, -17, 4, 4, gold)
  tile.oval(0, -17, 2, 2, ink)
  tile.box(-22, -47, 44, 13, ink)
  tile.box(-20, -45, 40, 10, '#675260')
  // An upward-facing bronze mortar, framed by the battlements.
  tile.oval(0, -46, 13, 12, ink)
  tile.box(-13, -60, 26, 15, ink)
  tile.box(-10, -59, 20, 15, '#996034')
  tile.box(-8, -56, 6, 12, gold)
  tile.oval(0, -60, 16, 10, ink)
  tile.oval(0, -60, 14, 8, gold)
  tile.oval(-1, -61, 11, 6, light)
  tile.oval(0, -60, 10, 5, ink)
  tile.oval(0, -59, 6, 2, '#ec572c')
  for (const x of [-22, -10, 3, 15]) {
    tile.box(x - 1, -46, 9, 12, ink)
    tile.box(x, -44, 7, 9, '#bd9d88')
    tile.box(x, -44, 7, 3, light)
  }

  const damaged = paintDamage(ctx, tile.canvas, towerDamageX, damageY, [
    copy => {
      crack(copy, 58, 83, 1)
      stones(copy, 62, 124)
    },
    copy => {
      breakTop(copy, 49, [82, 77])
      crack(copy, 84, 94, -1)
      stones(copy, 86, 126)
    },
    copy => {
      breakTop(copy, 84, [82, 87])
      copy.ctx.clearRect(94, 0, 2, 88)
      breakTop(copy, 49, [89, 84, 80])
      crack(copy, 69, 78, 1)
    },
  ])
  for (let frame = 0; frame < towerFrames; frame++) {
    ctx.save()
    ctx.translate(frame * 144 + 72, towerY + 115)
    if (!frame) ctx.drawImage(tile.canvas, -72, -115)
    else {
      const rand = random(232)
      oval(0, 3, 25, 12, '#58434a99')
      for (let j = 0; j < 32; j++) {
        const x = rand(40) - 20, y = rand(16) - 9
        box(x - 1, y - 1, 9, 6, ink)
        box(x, y, 7, 4, stone[rand(4)])
      }
      const drop = frame * frame * 6
      if (drop < 85) ctx.drawImage(damaged, 0, 0, 144, 127 - drop, -72, -115 + drop, 144, 127 - drop)
      const t = frame / (towerFrames - 1)
      ctx.globalAlpha = Math.min(1, (1 - t) * 2)
      for (let j = 0; j < 16; j++) {
        const x = (rand(52) - 26) * (.6 + t), y = 6 - rand(10) - frame * rand(10)
        oval(x, y, 9, 8, '#b37151')
        oval(x, y - 3, 9, 7, frame < 3 ? '#ffec9b' : '#f6d79d')
      }
      for (let j = 0; j < 15; j++) {
        const x = (rand(110) - 55) * (.2 + t)
        chip(brush, x, 6 - (27 + rand(31)) * 4 * t * (1 - t))
      }
    }
    ctx.restore()
  }

  oval(shellX + 10, towerY + 10, 9, 9, '#ff6a2288')
  oval(shellX + 10, towerY + 10, 6, 6, ink)
  oval(shellX + 10, towerY + 10, 5, 5, '#ff5420')
  oval(shellX + 9, towerY + 9, 3, 3, '#fff492')
  ctx.save()
  ctx.translate(reach.u + reach.size / 2, towerY + reach.size / 2)
  ctx.setLineDash([6, 6])
  for (const r of [bombard.minRange, bombard.range]) {
    ctx.beginPath()
    ctx.ellipse(0, 0, r, r * projection, 0, 0, Math.PI * 2)
    ctx.lineWidth = 4
    ctx.strokeStyle = '#42213766'
    ctx.stroke()
    ctx.lineWidth = 2
    ctx.strokeStyle = r === bombard.range ? '#ff7755de' : '#fffbea'
    ctx.stroke()
  }
  ctx.restore()
}
