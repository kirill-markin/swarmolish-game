import { fireballFlightTicks, fireballSplitTicks } from '../fireball.ts'
import { effectTicks, projection, stride, type GameSnapshot, type MagicEffect, type Point, type View } from '../world.ts'
import { groundOffset, sigilSize, sigilX, type Sigil } from './magic-tiles.ts'
import { abilityY } from './sheet.ts'
import type { Site } from './site-art.ts'

const tau = 2 * Math.PI
const clamp = (x: number) => Math.min(1, Math.max(0, x))

// Tactical footprints and warnings share the scaled label pass, underneath HP bars.
// The simulation sends one record per field, independent of how many troops it hits.
export function drawMagic(
  view: View, now: GameSnapshot, sites: readonly Site[], alpha: number, idleTicks: number, reduced: boolean,
  effects: boolean, labels: number[], upperRight: Point, origin: Point | undefined,
) {
  const tick = now.tick + alpha + idleTicks
  const ornaments = effects && !reduced
  const phase = ornaments ? (now.summonTick === undefined ? tick : now.summonTick + alpha) / 7 : 0
  // Signed screen dimensions mirror a painted streak without changing its atlas address.
  function stamp(kind: Sigil, x: number, y: number, width: number, height: number) {
    const left = Math.round(x - width / 2), top = Math.round(y - height / 2)
    if (Math.abs(width) < 1 || Math.abs(height) < 1 || Math.min(left, left + width) >= view.w ||
      Math.min(top, top + height) >= view.h || Math.max(left, left + width) <= 0 || Math.max(top, top + height) <= 0) return
    labels.push(left, top, sigilX[kind], -abilityY, width, height, sigilSize, sigilSize)
  }
  // Match the projected footprint center baked into a square cell.
  function grounded(kind: Sigil, x: number, y: number, size: number) {
    stamp(kind, x, y - size * groundOffset, size, size)
  }
  function mark(kind: Sigil, x: number, y: number, radius: number) {
    const size = radius * sigilSize / 22
    stamp(kind, x, y, size, size * projection)
  }
  function burningGround(x: number, y: number, radius: number) {
    const size = radius * (1.55 + Math.sin(phase * 2) * .1)
    stamp('lava', x, y - size * .1, size, size)
  }
  function sparks(x: number, y: number, radius: number, count: number) {
    if (!ornaments) return
    for (let i = 0; i < count; i++) {
      const a = i * tau / count + phase * .6
      const size = 10 + 4 * Math.sin(phase * 2 + i)
      stamp('star', x + Math.cos(a) * radius, y + Math.sin(a) * radius * projection, size, size)
    }
  }

  function spell(field: MagicEffect, clock: number, tick: number, cx: number, cy: number) {
    if (field.silent || tick >= field.until) return
    const { kind, radius: r, end } = field
    const x = cx + field.x, y = cy + field.y * projection
    const age = tick - field.tick, progress = reduced ? .7 : clamp(age / (field.until - field.tick))
    const wave = 1 - (1 - progress) ** 3
    switch (kind) {
      case 'fireball': {
        // Interpolation may reach the ground before the simulation confirms the hit.
        if (clock < field.tick) {
          const travel = end ? fireballSplitTicks : fireballFlightTicks
          if (age < -travel) break
          mark('warn', x, y, r)
          if (reduced) break
          // Split shots arc out from the first blast. The primary enters from the screen corner.
          const dx = end ? end.x - field.x : Math.max(r, upperRight.x - x + r / 2)
          const dy = end ? (end.y - field.y) * projection : Math.min(-r, upperRight.y - y - r / 2)
          const arc = end ? 3 * r : -dy * .3
          const back = clamp(-age / travel)
          const width = dx < 0 ? -r : r
          const height = dy - arc * (1 - 2 * back) > 0 ? -r : r
          // The projectile head is in the lower left of the cell.
          const px = x + dx * back, py = y + dy * back - arc * back * (1 - back)
          stamp('flight', px + width * .26, py - height * .26, width, height)
          if (ornaments) stamp('star', px, py, r * .42, r * .42)
          break
        }
        if (field.burning) burningGround(x, y, r)
        mark('fire', x, y, r)
        if (age < 17) {
          const impact = reduced ? .43 : clamp(age / 17)
          const size = r * 2.1 * Math.sin((.12 + impact * .88) * Math.PI)
          grounded(kind, x, y, size)
          if (ornaments && impact < .25) stamp('star', x, y, r, r)
        }
        break
      }
      case 'healing':
      case 'resurrection':
      case 'shockWave': {
        const rise = kind === 'resurrection'
        const size = r * wave * (rise ? 1 : 2)
        mark(kind === 'healing' ? 'grace' : rise ? 'void' : 'ice', x, y, r * wave)
        if (kind === 'shockWave') stamp(kind, x, y - size * .15, size, size)
        else grounded(kind, x, y, size)
        if (kind !== 'shockWave') sparks(x, y - 36 * progress, r * wave * .78, 6)
        break
      }
      case 'arrowStorm': {
        mark('warn', x, y, r)
        // Each cell is an entire volley. Stagger its landing across the target area.
        const count = ornaments ? 4 : 1
        for (let i = 0; i < count; i++) {
          const t = reduced ? 1 : (age / 10 + i / count) % 1
          const h = 88 * (1 - t) ** 2
          const a = i * tau / count + phase * .2
          const d = count === 1 ? 0 : r * .57
          const size = count === 1 ? r * 1.8 : r * .92
          grounded(kind, x + Math.cos(a) * d + h * .6, y + Math.sin(a) * d * projection - h, size)
        }
        break
      }
      case 'giantsFist': {
        const drop = Math.max(0, 1 - progress * 4)
        const size = 2.1 * r * Math.min(1, 3 * (1 - progress))
        mark(drop ? 'warn' : 'fire', x, y, r)
        stamp(kind, x, y - size * .24 - drop ** 2 * 90, size, size)
        break
      }
      case 'iceWall': {
        if (!end) break
        const dx = end.x - field.x, dy = (end.y - field.y) * projection
        const n = Math.min(32, Math.max(1, Math.ceil(Math.hypot(dx, dy) / (r * 1.65))))
        for (let i = 0; i <= n; i++) {
          const t = dy < 0 ? 1 - i / n : i / n
          const size = (3.4 + .4 * Math.sin(2.4 * i)) * r * (reduced ? 1 : .35 + .65 * clamp(age / 6))
          stamp(kind, x + dx * t, y + dy * t - size * .19, dx * dy > 0 ? -size : size, size)
        }
        break
      }
      case 'protectiveDome': {
        const size = r * 2.14 * (reduced ? 1 : .6 + .4 * clamp(age / 7))
        mark('ice', x, y, r)
        grounded(kind, x, y, size)
        sparks(x, y - r * .3, r * .9, 5)
        break
      }
      case 'tornado': {
        const size = r * (2.12 + .12 * Math.sin(phase * 2))
        mark('ice', x, y, r)
        stamp(kind, x + 5 * Math.sin(phase * 3), y - size * .39, size, size)
        sparks(x, y - size * .54, r * .78, 4)
        break
      }
      case 'earthquake': {
        mark('fire', x, y, r)
        if (ornaments) mark('fire', x, y, r * wave)
        const size = r * (.65 + .5 * wave)
        stamp(kind, x + Math.sin(phase * 6) * 4, y - size * .1, size, size)
        break
      }
      case 'portal':
      case 'timeStop': {
        // Leave the field open for aiming troops after the spell materializes.
        const open = reduced ? 1 : clamp(age / 16)
        const size = (kind === 'portal' ? 96 : 118) * (1 - .5 * open)
        mark(kind === 'portal' ? 'void' : 'ice', x, y, r)
        grounded(kind, x, y - r * projection * open, size)
        if (kind === 'portal') sparks(x, y, r, 6)
        break
      }
    }
  }

  for (const field of now.magic ?? []) spell(field, now.tick, tick, view.cx, view.cy)
  // Only the root layer has a world origin. Its district can change mid-flight.
  if (origin && now.worldMagic && now.summonTick !== undefined) {
    const cx = view.cx - origin.x, cy = view.cy - origin.y * projection
    for (const field of now.worldMagic) spell(field, now.summonTick, now.summonTick + alpha, cx, cy)
  }

  for (const area of now.colossi ?? []) {
    // Presence is renewed every step and must survive the end of interpolation.
    if (tick > area.until) continue
    const x = view.cx + area.x, y = view.cy + area.y * projection
    const r = area.length, age = tick - area.tick
    const progress = reduced ? .7 : clamp(age / (area.until - area.tick))
    const { kind } = area
    switch (kind) {
      case 'pitch':
        burningGround(x, y, r)
        mark('fire', x, y, r)
        break
      case 'presence':
        mark('gold', x, y, r)
        sparks(x, y, r, 6)
        break
      case 'judgment':
      case 'sacredGround':
      case 'hellfire':
      case 'fireTrail': {
        const { width, facing } = area
        const dx = Math.cos(facing), dy = Math.sin(facing)
        const breath = kind === 'hellfire' || kind === 'fireTrail'
        const n = Math.ceil(r / 14)
        // Outline active ground effects. The Judge's moving blade shows its own path.
        if (kind !== 'judgment') for (let i = 0; i <= n; i++) {
          const t = i / n
          const cx = x + dx * r * t, cy = y + dy * r * t * projection
          const half = breath ? t * width : width
          const edge = breath ? 'warn' : 'star'
          stamp(edge, cx + dy * half, cy - dx * half * projection, 13, 13 * projection)
          if (half) stamp(edge, cx - dy * half, cy + dx * half * projection, 13, 13 * projection)
        }
        // Paint short sections in depth order. The slash advances during windup.
        const sections = Math.ceil(r / 32)
        for (let i = 0; i < sections; i++) {
          const t = (dy < 0 ? sections - i - .5 : i + .5) / sections
          if (kind === 'judgment' && t > progress) continue
          const half = breath ? t * width : width
          const lanes = breath ? 1 + Math.floor(half / 32) : 1
          for (let j = 0; j < lanes; j++) {
            const shift = half * ((2 * j + 1) / lanes - 1)
            const pulse = ornaments ? Math.sin(phase * 3 - t * 9 + j) : 0
            const size = breath ? 32 + half * .28 + pulse * 5 : 46
            const cx = x + dx * r * t - dy * shift
            const cy = y + (dy * r * t + dx * shift) * projection
            const lift = kind === 'hellfire' ? 45 * (1 - t) : 0
            // Fire trails descend to the right in the atlas, holy ground rises.
            const mirror = kind === 'hellfire' ? dx < 0 : kind === 'fireTrail' ? dx * dy < 0 : dx * dy > 0
            stamp(kind, cx, cy - lift - size * .15, mirror ? -size : size, size)
          }
        }
        break
      }
      case 'pillar': {
        const size = 215 * (reduced ? 1 : Math.min(1, 5 * (1 - progress)))
        mark('gold', x, y, r)
        grounded(kind, x, y, size)
        break
      }
      case 'quake':
      case 'fissures': {
        const size = r * (kind === 'quake' ? 2 * (1 - (1 - progress) ** 3) : 1.5 + .08 * Math.sin(phase * 2))
        stamp(kind, x, y - size * .07, size, size)
        mark('fire', x, y, r)
        break
      }
      case 'harvest':
        grounded(kind, x, y - 25 * progress, 2 * r)
        break
      case 'infernalGate': {
        const size = r * (2.8 + .16 * Math.sin(phase * 3))
        mark('fire', x, y, r)
        stamp(kind, x, y - size * .38, size, size)
        break
      }
    }
  }
  for (const effect of now.effects) {
    const age = tick - effect.tick
    if (age >= effectTicks) continue
    const x = view.cx + effect.x, y = view.cy + effect.y * projection
    const t = reduced ? .7 : age / effectTicks
    if (effect.kind === 'phoenix') {
      mark('fire', x, y, 120 * t)
      const size = 70 + 68 * t
      grounded(effect.kind, x, y - 24 * t, size)
      sparks(x, y - 12, 120 * t, 8)
    }
    if (effect.kind === 'soulHarvest' || effect.kind === 'bloodSacrifice') {
      stamp(effect.kind, x, y - 68 - 24 * t, 31, 31)
    }
  }
  for (const { kind, site, point, radius, until } of now.siteEffects ?? []) {
    if (tick >= until) continue
    const x = view.cx + point.x, y = view.cy + point.y * projection
    const source = sites[site]
    if (kind === 'beam') {
      const dx = x - source.x, dy = y - 10 - (source.y - 85)
      const size = 10 + 2 * radius
      const n = Math.min(48, Math.ceil(Math.hypot(dx, dy) / (size * .32)))
      for (let i = 0; i < n; i++) {
        const t = (i + .5) / n
        stamp(kind, source.x + dx * t, source.y - 85 + dy * t, dx < 0 ? -size : size, dy < 0 ? -size : size)
      }
      stamp('star', x, y - 10, 10 + 3 * radius, 10 + 3 * radius)
    } else if (kind === 'lava') {
      const size = radius * (1.85 + .1 * Math.sin(phase * 2))
      stamp(kind, x, y - size * .1, size, size)
      mark('fire', x, y, radius)
    } else if (kind === 'fall') {
      const t = reduced ? 1 : clamp(1 - (until - tick) / 27)
      const dx = source.x + (x - source.x) * t
      const dy = source.y + (y - source.y) * t - 65 * (1 - t ** 2)
      grounded(kind, dx, dy, 44)
    } else {
      const size = reduced ? 36 : 24 + 14 * clamp(1 - (until - tick) / 12)
      stamp('powder', x, y - size / 2, size, size)
    }
  }
  for (const site of sites) {
    if (site.explosive && now.hp[site.index]) stamp('powder', site.x + 14, site.barTop + 10, 19, 19)
  }
  for (const { target, full } of now.meals ?? []) {
    const i = (-target - 1) * stride
    const x = target < 0 ? now.data[i] : now.guards[target].x
    const y = target < 0 ? now.data[i + 1] : now.guards[target].y
    stamp(full ? 'pause' : 'gulp', view.cx + x, view.cy + y * projection - 57, 19, 19)
  }
}
