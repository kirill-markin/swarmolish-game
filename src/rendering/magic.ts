import { fireballFlightTicks, fireballSplitTicks } from '../fireball.ts'
import { effectTicks, projection, stride, type GameSnapshot, type MagicEffect, type Point, type View } from '../world.ts'
import { sigilSize, sigilX, type Sigil } from './magic-tiles.ts'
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
  const phase = reduced ? 0 : (now.summonTick === undefined ? tick : now.summonTick + alpha) / 7
  const ornaments = effects && !reduced
  function stamp(kind: Sigil, x: number, y: number, width: number, height: number) {
    const left = Math.round(x - width / 2), top = Math.round(y - height / 2)
    if (left >= view.w || top >= view.h || left + width <= 0 || top + height <= 0 || width < 1 || height < 1) return
    labels.push(left, top, sigilX[kind], -abilityY, width, height, sigilSize, sigilSize)
  }
  function mark(kind: Sigil, x: number, y: number, radius: number) {
    const size = radius * sigilSize / 22
    stamp(kind, x, y, size, size * projection)
  }
  function orbit(kind: Sigil, x: number, y: number, radius: number, size: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = i * tau / count + phase * .3
      stamp(kind, x + Math.cos(a) * radius, y + Math.sin(a) * radius * projection, size, size)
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
          const spacing = Math.min(.05, .24 * r / Math.hypot(dx, dy))
          for (let i = ornaments && !end ? 6 : 0; i >= 0; i--) {
            const t = back + i * spacing
            if (t > 1) continue
            const size = r * (1 - i * .13)
            stamp('spark', x + dx * t, y + dy * t - arc * t * (1 - t), size, size)
          }
          break
        }
        if (age < 17) {
          const impact = reduced ? .43 : clamp(age / 17)
          const size = r * 1.6 * Math.sin((.12 + impact * .88) * Math.PI)
          mark('fire', x, y, r)
          stamp('cloud', x, y - size * .42, size, size)
          if (ornaments && impact < .25) stamp('star', x, y, r, r)
        }
        if (field.burning) {
          mark('magma', x, y, r)
          orbit('flame', x, y - 10, r * .67, 25, ornaments ? 8 : 3)
        }
        break
      }
      case 'healing':
      case 'resurrection':
        mark(kind === 'healing' ? 'grace' : 'void', x, y, r * wave)
        orbit(kind === 'healing' ? 'heal' : 'soul', x, y - 22 * progress, r * wave * .78, 16, ornaments ? 8 : 3)
        if (kind === 'resurrection') stamp('judgment', x, y - r / 2, r * .23, r)
        break
      case 'shockWave':
        mark('ice', x, y, r * wave)
        if (ornaments) orbit('shard', x, y - Math.sin(Math.PI * progress) * 18, r * wave, 15, 11)
        break
      case 'arrowStorm':
        mark('warn', x, y, r)
        for (let i = 0; i < (ornaments ? 26 : 8); i++) {
          const a = i * 2.4, d = r * Math.sqrt((i * 13 % 27) / 27)
          const h = reduced ? 0 : 120 * (1 - (age / 10 + i * .38) % 1)
          stamp('bolt', x + Math.cos(a) * d - h * .5, y + Math.sin(a) * d * projection - h, 22, 23)
        }
        break
      case 'giantsFist': {
        const drop = Math.max(0, 1 - progress * 4)
        const size = 2.1 * r * Math.min(1, 3 * (1 - progress))
        mark(drop ? 'warn' : 'crack', x, y, r)
        stamp('fist', x, y - size * .4 - drop ** 2 * 90, size, size)
        break
      }
      case 'iceWall': {
        if (!end) break
        const dx = end.x - field.x, dy = (end.y - field.y) * projection
        const n = Math.min(32, Math.max(1, Math.ceil(Math.hypot(dx, dy) / (r * 1.65))))
        for (let i = 0; i <= n; i++) {
          const t = dy < 0 ? 1 - i / n : i / n
          const height = (32 + 7 * Math.sin(2.4 * i)) * (reduced ? 1 : .35 + .65 * clamp(age / 6))
          stamp('glacier', x + dx * t, y + dy * t - height * .35, 3.2 * r, height)
        }
        break
      }
      case 'protectiveDome':
        mark('ice', x, y, r)
        stamp('dome', x, y - r * .32, r * 2.18, r * 2.18)
        if (ornaments) orbit('star', x, y - r * .3, r * .9, 15, 5)
        break
      case 'tornado':
        mark('ice', x, y, r)
        for (let i = 0; i < 7; i++) {
          const w = r * (.36 + i * .28)
          const h = i * r * .32
          const cx = x + Math.sin(phase * 2 - i) * i * 1.5
          stamp('vortex', cx, y - h, w, w * .46)
          if (ornaments) stamp('stone', cx + w * Math.cos(phase * 3 + i) * .54, y - h, 10, 10)
        }
        break
      case 'earthquake':
        mark('crack', x, y, r)
        mark('fire', x, y, r * wave)
        if (ornaments) for (let i = 0; i < 12; i++) {
          const a = i * 2.4, d = r * (.25 + i * .06)
          const size = 8 + (i * 7) % 12, lift = Math.abs(Math.sin(phase * 3 + i)) * size
          stamp('stone', x + Math.cos(a) * d, y + Math.sin(a) * d * projection - lift, size, size)
        }
        break
      case 'portal':
        mark('void', x, y, r)
        stamp('gate', x, y - r * .63, r, r * 1.55)
        if (ornaments) orbit('star', x, y, r, 13, 6)
        break
      case 'timeStop':
        mark('clock', x, y, r)
        orbit('pause', x, y, r * .79, 16, 4)
        break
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
    switch (area.kind) {
      case 'presence':
        mark('gold', x, y, r)
        if (ornaments) orbit('star', x, y, r, 14, 8)
        break
      case 'judgment':
      case 'sacredGround':
      case 'hellfire':
      case 'fireTrail': {
        const { width, facing, kind } = area
        const dx = Math.cos(facing), dy = Math.sin(facing)
        const breath = kind === 'hellfire' || kind === 'fireTrail'
        const n = Math.ceil(r / 12)
        for (let i = 0; i <= n; i++) {
          const t = i / n
          const cx = x + dx * r * t, cy = y + dy * r * t * projection
          const half = breath ? t * width : width
          if (breath) {
            const jet = kind === 'hellfire'
            const h = jet ? 45 * (1 - t) : 0
            // Trace the edges, then scatter flames across the widening cone.
            stamp('spark', cx + dy * half, cy - dx * half * projection, 14, 8)
            stamp('spark', cx - dy * half, cy + dx * half * projection, 14, 8)
            const lanes = 1 + Math.floor(half / 30)
            for (let j = 0; j < lanes; j++) {
              const pulse = Math.sin(phase * 3 + i * 2.4 + j)
              const shift = half * ((2 * j + 1 + .6 * pulse) / lanes - 1)
              const px = cx - dy * shift, py = cy + dx * shift * projection
              if (!jet) mark('magma', px, py, Math.min(20, 7 + half / 2))
              if (jet || ornaments) {
                const size = (jet ? 24 : 12) + half * .23 + pulse * 5
                stamp('flame', px, py - h - size * .4, size, size)
              }
            }
          } else {
            for (const sign of [-1, 1]) {
              stamp(kind === 'judgment' ? 'spark' : 'soul', cx + sign * dy * half, cy - sign * dx * half * projection, 16, 8)
            }
            if (kind === 'judgment' && t <= progress) stamp('star', cx, cy, 17, 15)
            if (kind === 'sacredGround') {
              if (age < 10) stamp('judgment', cx, cy - 54, width, 108)
              if (i % 3 === 0) stamp('heal', cx, cy - 8, 15, 15)
            }
          }
        }
        break
      }
      case 'pillar':
        mark('gold', x, y, r)
        stamp('judgment', x, y - 108, r, 216)
        break
      case 'quake':
      case 'fissures':
        mark(area.kind === 'quake' ? 'fire' : 'crack', x, y, r)
        break
      case 'harvest':
        stamp('blood', x, y - 20 - 25 * progress, r, r)
        break
      case 'infernalGate':
        mark('fire', x, y, r)
        stamp('gate', x, y - r, 2 * r, 3 * r)
        break
    }
  }
  for (const effect of now.effects) {
    const age = tick - effect.tick
    if (age >= effectTicks) continue
    const x = view.cx + effect.x, y = view.cy + effect.y * projection
    const t = reduced ? .7 : age / effectTicks
    if (effect.kind === 'phoenix') {
      mark('fire', x, y, 120 * t)
      orbit('flame', x, y - 12, 120 * t, 32, ornaments ? 16 : 6)
    }
    if (effect.kind === 'soulHarvest' || effect.kind === 'bloodSacrifice') {
      stamp(effect.kind === 'soulHarvest' ? 'soul' : 'heart', x, y - 68 - 24 * t, 25, 25)
    }
  }
  for (const { kind, site, point, radius, until } of now.siteEffects ?? []) {
    if (tick >= until) continue
    const x = view.cx + point.x, y = view.cy + point.y * projection
    const source = sites[site]
    if (kind === 'beam') {
      const dx = x - source.x, dy = y - 10 - (source.y - 85)
      const n = Math.min(62, Math.ceil(Math.hypot(dx, dy) / 3))
      for (let i = 0; i < n; i++) {
        stamp('beam', source.x + dx * i / n, source.y - 85 + dy * i / n, 7 + radius, 7 + radius)
      }
      stamp('star', x, y - 10, 10 + 3 * radius, 10 + 3 * radius)
    } else if (kind === 'lava') {
      mark('magma', x, y, radius)
      mark('fire', x, y, radius)
      if (ornaments) orbit('flame', x, y - 9, radius * .5, 17, 4)
    } else {
      mark('warn', x, y, radius)
      if (kind === 'fall') {
        const t = reduced ? .8 : clamp(1 - (until - tick) / 27)
        const dx = source.x + (x - source.x) * t
        const dy = source.y + (y - source.y) * t - 65 * (1 - t ** 2)
        stamp('stone', dx, dy, 29, 29)
      } else {
        const size = 24 + 14 * clamp(1 - (until - tick) / 12)
        stamp('powder', x, y - size / 2, size, size)
      }
    }
  }
  for (const site of sites) {
    if (site.explosive && now.hp[site.index]) stamp('powder', site.x + 14, site.barTop + 10, 17, 17)
  }
  for (const { target, full } of now.meals ?? []) {
    const i = (-target - 1) * stride
    const x = target < 0 ? now.data[i] : now.guards[target].x
    const y = target < 0 ? now.data[i + 1] : now.guards[target].y
    stamp(full ? 'pause' : 'gulp', view.cx + x, view.cy + y * projection - 57, 14, 14)
  }
}
