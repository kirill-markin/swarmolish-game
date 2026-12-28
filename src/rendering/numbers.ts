import { damageTicks, projection, type Damage, type View } from '../world.ts'
import { pixels, random } from './pixels.ts'
import { digitTiles } from './sheet.ts'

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
const strip = glyphs.length * width
const fades = 6
export const digitSheet = { u, v, width: strip * fades, height: palettes.length * 2 * height }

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
      for (let fade = 0; fade < fades; fade++) {
        ctx.globalAlpha = 1 - fade / fades
        ctx.drawImage(tile.canvas, u + fade * strip + digit * width, top)
      }
      ctx.globalAlpha = 1
      ctx.drawImage(tile.canvas, u + digit * width, top + height, width, height)
    }
  }
  ctx.restore()
}

const lift = { melee: 13, arrow: 9, blast: 14, fire: 48, sappers: 16, incoming: 12 }
type Sprite = (x: number, y: number, u: number, v: number, w: number, h: number) => void

export function drawDamageNumbers(view: View, damage: readonly Damage[], time: number, reduced: boolean, sprite: Sprite) {
  // Snapshots keep whole ticks in impact order. Restart the sequence each tick
  // so older hits expiring cannot change the path of a number in flight.
  let roll: ReturnType<typeof random> | undefined
  for (let i = 0; i < damage.length; i++) {
    const hit = damage[i]
    const age = time - hit.tick
    if (age >= damageTicks) continue
    if (!roll || hit.tick !== damage[i - 1].tick) roll = random(Math.imul(hit.tick, 0x9e3779b9))
    const t = reduced ? 0 : age / damageTicks
    const drift = (roll(49) - 24) * t
    const rise = (32 + roll(17)) * t * (2 - t)
    const pop = !reduced && age < 3
    const fade = Math.max(0, Math.floor(age - damageTicks + fades))
    const top = v + (Number(hit.kind === 'incoming') * 2 + Number(pop)) * height
    const step = pop ? 8 : 6
    const text = String(hit.amount)
    const size = text.length * step
    let left = Math.round(view.cx + hit.x + drift - size / 2)
    const above = Math.round(view.cy + hit.y * projection - (hit.elevation ?? 0) - lift[hit.kind] - rise - (pop ? 6 : 5))
    if (left + size < 0 || left >= view.w || above + height <= 0 || above >= view.h) continue
    for (const char of text) {
      sprite(left, above, u + Number(char) * width + fade * strip, top, step + 1, pop ? height : 10)
      left += step
    }
  }
}
