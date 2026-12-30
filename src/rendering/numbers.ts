import { pixels } from './pixels.ts'
import { digitTiles } from './sheet.ts'
import { castleY } from './troop.ts'

export const unitBar = { u: 352, v: castleY, width: 4, height: 6 }

// Five-bit rows.
const glyphs = [
  [14, 27, 27, 27, 27, 27, 14],
  [6, 14, 6, 6, 6, 6, 15],
  [30, 3, 3, 14, 24, 24, 31],
  [30, 3, 3, 14, 3, 3, 30],
  [3, 7, 15, 27, 31, 3, 3],
  [31, 24, 24, 30, 3, 3, 30],
  [14, 24, 24, 30, 27, 27, 14],
  [31, 3, 3, 6, 6, 12, 12],
  [14, 27, 27, 14, 27, 27, 14],
  [14, 27, 27, 15, 3, 3, 14],
]
const palettes = [
  ['#fffde0', '#ffe65a', '#ff9e22'],
  ['#ffdbb0', '#ff6f56', '#f53547'],
]
const { u, v, width, height } = digitTiles
export const digitStrip = glyphs.length * width
export const digitFades = 6
export const digitSheet = { u, v, width: digitStrip * digitFades, height: palettes.length * 2 * height }

export function paintNumbers({ ctx }: ReturnType<typeof pixels>) {
  const tile = pixels(7, 10)
  ctx.save()
  for (const [team, colors] of palettes.entries()) {
    for (const [digit, rows] of glyphs.entries()) {
      tile.ctx.clearRect(0, 0, 7, 10)
      for (const outline of [true, false]) {
        for (const [y, row] of rows.entries()) {
          for (let x = 0; x < 5; x++) {
            if (!(row & (16 >> x))) continue
            if (outline) tile.box(x, y, 3, 4, '#211b32')
            else tile.box(x + 1, y + 1, 1, 1, colors[y < 2 ? 0 : y < 5 ? 1 : 2])
          }
        }
      }
      const top = v + team * 2 * height
      for (let fade = 0; fade < digitFades; fade++) {
        ctx.globalAlpha = 1 - fade / digitFades
        ctx.drawImage(tile.canvas, u + fade * digitStrip + digit * width, top)
      }
      ctx.globalAlpha = 1
      ctx.drawImage(tile.canvas, u + digit * width, top + height, width, height)
    }
  }
  ctx.restore()
}
