import { damageTicks, projection, type Damage, type View } from '../world.ts'
import { random } from '../random.ts'
import type { Faction } from '../content/creatures.ts'
import { pulse, pulseTile } from './abilities.ts'
import { abilityY, badgeSize, badgeTile, digitTiles, meterTile } from './sheet.ts'
import { digitStrip, digitFades, unitBar } from './numbers.ts'

const { u, v, width, height } = digitTiles
const lift = { melee: 13, arrow: 9, blast: 14, fire: 48, sappers: 16, incoming: 12 }
export type DamageGroup = { view: View, damage: readonly Damage[], time: number }

export type Buff = 'barracks' | 'ward' | 'arsenal'
export type BattleBar = { x: number, bottom: number } & (
  | { kind: 'inspection', buffs: readonly Buff[] }
  | { kind: 'unit', fraction: number, team: Faction, poseHeight: number, buffs?: readonly Buff[] }
  | { kind: 'building', fraction: number, team: Faction, radius: number, buffs?: readonly Buff[] }
  | { kind: 'wall', fraction: number, team: Faction }
  | { kind: 'training', fraction: number }
)

// Four screen pixels per cell keep the search bounded even when hundreds of bars overlap.
function barGrid(zoom: number) {
  let widest = 0
  const occupied = new Set<number>()
  const step = 4 / zoom
  const cell = (x: number) => Math.floor(x / step)
  function mark(x: number, y: number, w: number, h: number) {
    widest = Math.max(widest, w)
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
    const reach = Math.ceil((widest + w) / step) + 1
    for (let i = 1; i <= reach; i++) {
      const shift = i * direction
      if (clear(left + shift, top, right + shift, bottom)) return x + shift * step
      if (clear(left - shift, top, right - shift, bottom)) return x - shift * step
    }
    return x
  }
  return { mark, avoid }
}

export function drawLabels(bars: readonly BattleBar[], hits: readonly DamageGroup[], zoom: number, density: number,
  reduced: boolean, labels: number[]) {
  const pixel = 1 / density
  const snap = (value: number) => Math.round(value * density) * pixel
  const fit = (size: number, min: number, max: number) => {
    const units = density / zoom
    return pixel * Math.max(1, Math.min(Math.floor(max * units), Math.max(Math.ceil(min * units), Math.round(size * units))))
  }
  const unitWidth = 22 + (zoom - 1) * (zoom < 1 ? 17.5 : 8)
  const unitHeight = zoom < 1 ? 5 : 5 + zoom
  const grid = barGrid(zoom)
  const icon = zoom > 2 * density ? 14 / zoom : fit(12 * zoom, 10, 14)
  const ward = pulseTile('shields', 1)
  const markers: number[] = []
  function markBuffs(buffs: readonly Buff[], left: number, top: number) {
    if (hits.length) grid.mark(left, top, icon * buffs.length, icon)
    for (const buff of buffs) {
      if (buff === 'ward') {
        const size = icon * pulse.size / badgeSize
        const pad = (size - icon) / 2
        markers.push(left - pad, top - pad, ward.u, -(abilityY + ward.v), size, size, pulse.size, pulse.size)
      } else {
        const { u, v } = badgeTile(buff)
        markers.push(left, top, u, -v, icon, icon, badgeSize, badgeSize)
      }
      left += icon
    }
  }
  const layouts = bars.map(bar => {
    let w: number, h: number
    if (bar.kind === 'inspection') {
      markBuffs(bar.buffs, snap(bar.x - icon * bar.buffs.length / 2), snap(bar.bottom) - icon)
      return
    }
    if (bar.kind === 'unit') {
      const growth = Math.min(1, Math.max(0, (bar.poseHeight - 23) / 23))
      w = fit(unitWidth + growth * 32 * zoom, 15 + growth * 9, 36 + growth * 100)
      h = fit(unitHeight + growth * 3 * zoom, 5 + growth, 8 + growth * 8)
    } else if (bar.kind === 'training') {
      w = fit(36 * zoom, 20, 64)
      h = fit(6 * zoom, 5, 10)
      const badge = fit(badgeSize * zoom, 12, 24)
      const x = snap(bar.x - (badge + w) / 2)
      const y = snap(bar.bottom - fit(12 * zoom, 8, 20)) - badge
      if (hits.length) grid.mark(x, y, w + badge, badge)
      return { bar, x, y, w, h, badge }
    } else if (bar.kind === 'wall') {
      w = fit(24 * zoom, 15, 48)
      h = fit(5 * zoom, 5, 10)
    } else {
      const [maxWidth, maxHeight] = bar.radius >= 40 ? [168, 18] : bar.radius >= 28 ? [128, 16] : [88, 12]
      w = fit(maxWidth * zoom / 2, 24, maxWidth)
      h = fit(8 * zoom, 6, maxHeight)
    }
    const x = snap(bar.x - w / 2), y = snap(bar.bottom) - h
    if (bar.kind !== 'wall' && bar.buffs?.length) {
      if (bar.kind === 'unit' && bar.buffs.length > 1) markBuffs(bar.buffs, snap(bar.x - bar.buffs.length * icon / 2), y - icon)
      else markBuffs(bar.buffs, x + w + pixel, snap(y + (h - icon) / 2))
    }
    if (hits.length) grid.mark(x, y, w, h)
    return { bar, x, y, w, h, badge: 0 }
  })
  for (const group of hits) drawDamageNumbers(group, reduced, Math.min(1, 2 / zoom), grid, labels)

  // Negative source Y selects a scaled overlay. Depth and team store the source dimensions.
  for (const layout of layouts) {
    if (!layout) continue
    const { bar, x, y, w, h, badge } = layout
    if (bar.kind === 'training') {
      const helmet = badgeTile('barracks')
      const { u, v, width } = meterTile
      const top = y + snap((badge - h) / 2)
      const edge = h >= 3 * pixel ? Math.max(pixel, snap(h / 6)) : 0
      const fill = snap((w - edge * 2) * bar.fraction)
      labels.push(x, y, helmet.u, -helmet.v, badge, badge, badgeSize, badgeSize,
        x + badge, top, u, -v, w, h, width + 2, 6)
      if (fill > 0) labels.push(x + badge + edge, top + edge, u, -v - 7, fill, h - 2 * edge, width, 4)
      continue
    }
    const edge = Math.max(pixel, snap((h * zoom >= 10 ? 2 : 1) / zoom))
    // At the closest zoom one buffer pixel can span the whole bar height.
    const inset = h >= 3 * edge ? edge : 0
    const inner = Math.max(pixel, w - edge * 2)
    const fill = Math.max(pixel, snap(inner * bar.fraction))
    const { u, v, height } = unitBar
    labels.push(x, y, u, -v, w, h, 1, height,
      x + edge, y + inset, u + 1, -v, inner, h - 2 * inset, 1, height,
      x + edge, y + inset, u + 2 + bar.team, -v, fill, h - 2 * inset, 1, height)
    if (bar.kind === 'building' && inset && inner >= 12 * edge) {
      for (let i = 1; i <= 3; i++) {
        const tick = x + edge + snap(inner * i / 4 - edge / 2)
        labels.push(tick, y, u, -v, edge, 2 * edge, 1, height)
      }
    }
  }
  for (const value of markers) labels.push(value)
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
