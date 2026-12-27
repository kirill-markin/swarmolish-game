import { shadowInk } from './lighting.ts'
import { bombard } from '../content/bombard.ts'
import { projection } from '../world.ts'
import { arrowSize, arrowY } from './archer.ts'
import { battlement, gold, ink, light, roundTower, type Brush } from './masonry.ts'
import { pixels, random } from './pixels.ts'

export const towerY = arrowY + arrowSize
export const towerFrames = 6
export const shellX = towerFrames * 144
export const reach = { u: shellX + 24, size: 2 * bombard.range + 6 }

function mortar({ box, oval }: Brush) {
  oval(0, -42, 16, 9, ink)
  oval(0, -43, 14, 7, '#ac6338')
  oval(0, -44, 13, 7, '#ffb733')
  for (let i = -12; i <= 12; i++) {
    const bottom = -45 + Math.round(0.55 * Math.sqrt(144 - i * i))
    const bronze = i < -9 ? '#ce7634' : i < -6 ? '#ffe173' : i < -2 ? '#f59929' : i < 6 ? '#ab5128' : '#653044'
    box(i, -60, 1, bottom + 63, ink)
    box(i, -60, 1, bottom + 61, bronze)
    box(i, bottom - 4, 1, 2, '#59293c')
    box(i, bottom - 2, 1, 1, gold)
  }
  oval(0, -57, 16, 10, ink)
  oval(0, -58, 15, 9, '#a34d28')
  oval(0, -60, 16, 10, ink)
  oval(0, -60, 14, 8, gold)
  oval(-1, -61, 12, 7, light)
  oval(0, -60, 11, 6, '#773539')
  oval(0, -59, 10, 5, ink)
  oval(0, -57, 7, 2, '#cf3025')
  oval(-1, -57, 4, 1, '#ff9226')
}

function bombardTower() {
  const tile = pixels(144, 152)
  const { ctx, oval, box } = tile
  ctx.translate(72, 115)
  roundTower(tile, 0, -41, 18, 40)
  for (let x = -7; x <= 7; x++) {
    const top = -29 + Math.round(x / 6)
    box(x, top, 1, 31 - Math.abs(x), ink)
    if (Math.abs(x) < 7) box(x, top, 1, 29 - Math.abs(x), x < 3 ? '#e33539' : '#952436')
    box(x, top + 2, 1, 2, gold)
  }
  oval(0, -14, 4, 4, gold)
  oval(0, -14, 2, 2, ink)
  for (const x of [-13, 13]) {
    box(x - 2, -26, 5, 12, ink)
    box(x - 1, -25, 2, 9, '#6d4650')
    box(x - 2, -15, 5, 1, '#fed998')
  }
  oval(0, -38, 25, 14, ink)
  oval(0, -40, 24, 13, '#97717a')
  oval(0, -42, 25, 14, ink)
  oval(0, -42, 23, 12, light)
  oval(0, -42, 19, 10, '#634659')
  oval(0, -41, 17, 8, '#392c46')
  for (const x of [-20, 20]) battlement(tile, x - 4, -54, 9, 6, 8)
  mortar(tile)
  for (const x of [-21, -13, 13, 21]) battlement(tile, x - 4, Math.abs(x) === 21 ? -45 : -39, 9, 5, 7)
  battlement(tile, -5, -36, 11, 5, 7)
  return tile.canvas
}

export function paintBombard({ ctx, oval, box }: Brush) {
  const tower = bombardTower()
  const stone = ['#b49284', '#e3c69d', '#cfad8f', '#edd2a6']

  for (let frame = 0; frame < towerFrames; frame++) {
    ctx.save()
    ctx.translate(frame * 144 + 72, towerY + 115)
    if (!frame) ctx.drawImage(tower, -72, -115)
    else {
      const rand = random(232)
      oval(3, 2, 26, 13, shadowInk + '66')
      for (let j = 0; j < 32; j++) {
        const x = rand(40) - 20, y = rand(16) - 9
        box(x - 1, y - 1, 9, 6, ink)
        box(x, y, 7, 4, stone[rand(4)])
        box(x, y, 6, 1, light)
        box(x + 5, y + 1, 2, 3, '#72566a')
      }
      oval(3, 0, 10, 6, ink)
      oval(3, -1, 9, 4, '#af5a32')
      oval(3, -2, 8, 4, gold)
      oval(3, -2, 6, 3, ink)
      box(-6, 2, 6, 4, '#846679')
      box(-6, 2, 5, 1, light)
      const drop = frame * frame * 6
      if (drop < 85) ctx.drawImage(tower, 0, 0, 144, 127 - drop, -72, -115 + drop, 144, 127 - drop)
      ctx.globalAlpha = 1 - frame / (towerFrames - 1)
      for (let j = 0; j < 16; j++) {
        const x = rand(52) - 26, y = 6 - rand(10) - frame * rand(10)
        oval(x, y, 8, 7, j % 2 ? '#ffda81' : '#df904d')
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
