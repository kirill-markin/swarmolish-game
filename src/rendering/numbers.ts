import { damageTicks, projection, type Damage, type GameSnapshot, type View } from '../world.ts'
import { pixels } from './pixels.ts'
import { digitTiles } from './sheet.ts'

// Five-bit rows, with a narrow decimal point after the ten digits.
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
  [0, 0, 0, 0, 0, 24, 24],
]
const palettes = [
  ['#fffde0', '#ffe65a', '#ff9e22'],
  ['#ffdbb0', '#ff6f56', '#f53547'],
]
const { u, v, width, height } = digitTiles
const strip = glyphs.length * width
const fades = 6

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

const lift = { melee: 14, arrow: 11, blast: 14, fire: 48, sappers: 16, incoming: 12 }
const cellWidth = 11, cellHeight = 13
type Label = { hit: Damage, x: number, y: number, text: string, first: number, cells: number }
type Sprite = (x: number, y: number, u: number, v: number, w: number, h: number) => void

function span(text: string, step: number) {
  return text.length * step - (text.includes('.') ? 3 : 0)
}

// Reserve cells in a grid rising with the numbers. Once placed, even simultaneous
// hits keep their lanes when older labels expire or the camera moves.
function place(hit: Damage, speed: number, occupied: Set<number>): Label {
  const text = String(hit.amount)
  const cells = Math.ceil((span(text, 8) + 1) / cellWidth)
  const column = Math.round(hit.x / cellWidth - (cells - 1) / 2)
  const row = Math.round((hit.y * projection - lift[hit.kind] + speed * hit.tick) / cellHeight)
  for (let radius = 0; ; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      const dx = radius - Math.abs(dy)
      for (const side of dx ? [-dx, dx] : [0]) {
        const x = column + side, y = row + dy
        const first = y * 65536 + x
        let free = 0
        while (free < cells && !occupied.has(first + free)) free++
        if (free === cells) {
          for (let i = 0; i < cells; i++) occupied.add(first + i)
          return { hit, text, first, cells, x: (x + (cells - 1) / 2) * cellWidth, y: y * cellHeight - speed * hit.tick }
        }
      }
    }
  }
}

export function createDamageNumbers() {
  let labels: Label[] = []
  let session = -1, lastTick = -Infinity, speed = 0
  const occupied = new Set<number>()

  return function draw(view: View, now: GameSnapshot, time: number, reduced: boolean, sprite: Sprite) {
    const rise = reduced ? 0 : 1.5
    if (session !== now.sessionId || now.tick < lastTick || rise !== speed) {
      labels = []
      occupied.clear()
      session = now.sessionId
      lastTick = -Infinity
      speed = rise
    }
    if (lastTick !== now.tick) {
      let expired = 0
      while (expired < labels.length && now.tick - labels[expired].hit.tick >= damageTicks) {
        const { first, cells } = labels[expired++]
        for (let i = 0; i < cells; i++) occupied.delete(first + i)
      }
      if (expired) labels.splice(0, expired)
      for (const hit of now.damage) {
        if (hit.tick > lastTick) labels.push(place(hit, speed, occupied))
      }
      lastTick = now.tick
    }
    for (const { hit, text, x, y } of labels) {
      const age = time - hit.tick
      if (age >= damageTicks) continue
      const pop = !reduced && age < 3
      const fade = Math.max(0, Math.floor(age - damageTicks + fades))
      const top = v + (Number(hit.kind === 'incoming') * 2 + Number(pop)) * height
      const step = pop ? 8 : 6
      const size = span(text, step)
      let left = Math.round(view.cx + x - size / 2)
      const above = Math.round(view.cy + y - speed * age - (pop ? 6 : 5))
      if (left + size < 0 || left >= view.w || above + height <= 0 || above >= view.h) continue
      for (const char of text) {
        const digit = char === '.' ? 10 : Number(char)
        const advance = char === '.' ? step - 3 : step
        sprite(left, above, u + digit * width + fade * strip, top, advance + 1, pop ? height : 10)
        left += advance
      }
    }
  }
}
