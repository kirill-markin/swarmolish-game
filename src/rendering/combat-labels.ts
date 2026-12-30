import { damageTicks, projection, type Damage, type View } from '../world.ts'
import { random } from '../random.ts'
import { digitTiles } from './sheet.ts'
import { digitStrip, digitFades, unitBar } from './numbers.ts'

const { u, v, width, height } = digitTiles
const lift = { melee: 13, arrow: 9, blast: 14, fire: 48, sappers: 16, incoming: 12 }
export type DamageGroup = { view: View, damage: readonly Damage[], time: number }

// Four screen pixels per cell keep the search bounded even when hundreds of bars overlap.
function barGrid(zoom: number, barWidth: number) {
  const occupied = new Set<number>()
  const step = 4 / zoom
  const cell = (x: number) => Math.floor(x / step)
  function mark(x: number, y: number, w: number, h: number) {
    for (let row = cell(y); row <= cell(y + h); row++) {
      for (let col = cell(x); col <= cell(x + w); col++) occupied.add(row * 65536 + col)
    }
  }
  function clear(left: number, top: number, right: number, bottom: number) {
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        if (occupied.has(row * 65536 + col)) return false
      }
    }
    return true
  }
  function avoid(x: number, y: number, w: number, h: number, direction: number) {
    if (!occupied.size) return x
    const left = cell(x), top = cell(y), right = cell(x + w), bottom = cell(y + h)
    if (clear(left, top, right, bottom)) return x
    const reach = Math.ceil((barWidth + w) / (2 * step)) + 1
    for (let i = 1; i <= reach; i++) {
      const shift = i * direction
      if (clear(left + shift, top, right + shift, bottom)) return x + shift * step
      if (clear(left - shift, top, right - shift, bottom)) return x - shift * step
    }
    return x
  }
  return { mark, avoid }
}

export function drawLabels(bars: readonly number[], hits: readonly DamageGroup[], zoom: number, density: number,
  reduced: boolean, labels: number[]) {
  const pixel = 1 / density
  const snap = (value: number) => Math.round(value * density) * pixel
  const width = 22 + (zoom - 1) * (zoom < 1 ? 17.5 : 8)
  const height = zoom < 1 ? 5 : 5 + zoom
  const fit = (size: number, min: number, max: number) => {
    const units = density / zoom
    return pixel * Math.min(Math.floor(max * units), Math.max(Math.ceil(min * units), Math.round(size * units)))
  }
  const w = fit(width, 15, 36), h = fit(height, 5, 8)
  const edge = Math.max(pixel, snap(1 / zoom))
  // At the closest zoom one buffer pixel can span the whole bar height.
  const inset = h >= 3 * edge ? edge : 0
  const inner = w - edge * 2
  if (hits.length) {
    const grid = barGrid(zoom, w)
    for (let i = 0; i < bars.length; i += 4) grid.mark(snap(bars[i] - w / 2), snap(bars[i + 1]) - h, w, h)
    for (const group of hits) drawDamageNumbers(group, reduced, Math.min(1, 2 / zoom), grid, labels)
  }
  // Negative source Y selects a scaled overlay. Depth and team store the source dimensions.
  for (let i = 0; i < bars.length; i += 4) {
    const x = snap(bars[i] - w / 2), y = snap(bars[i + 1]) - h
    const fill = Math.max(pixel, snap(inner * bars[i + 2]))
    const team = bars[i + 3]
    const { u, v, height } = unitBar
    labels.push(x, y, u, -v, w, h, 1, height,
      x + edge, y + inset, u + 1, -v, inner, h - 2 * inset, 1, height,
      x + edge, y + inset, u + 2 + team, -v, fill, h - 2 * inset, 1, height)
  }
}

function drawDamageNumbers({ view, damage, time }: DamageGroup, reduced: boolean, scale: number,
  grid: ReturnType<typeof barGrid>, labels: number[]) {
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
    const fade = Math.max(0, Math.floor(age - damageTicks + digitFades))
    const top = v + (Number(hit.kind === 'incoming') * 2 + Number(pop)) * height
    const step = pop ? 8 : 6
    const text = String(hit.amount)
    const size = (text.length * step + 1) * scale
    const rows = pop ? height : 10
    let left = Math.round(view.cx + hit.x + drift - size / 2)
    const above = Math.round(view.cy + hit.y * projection - (hit.elevation ?? 0) - lift[hit.kind] - rise - rows * scale / 2)
    if (left + size < 0 || left >= view.w || above + rows * scale <= 0 || above >= view.h) continue
    left = grid.avoid(left, above, size, rows * scale, drift < 0 ? -1 : 1)
    for (const char of text) {
      labels.push(left, above, u + Number(char) * width + fade * digitStrip, -top, (step + 1) * scale, rows * scale, step + 1, rows)
      left += step * scale
    }
  }
}
