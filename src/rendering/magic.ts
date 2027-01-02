import { fistImpactTick } from '../content/spells.ts'
import { fireballFlightTicks, fireballSplitTicks } from '../fireball.ts'
import { effectTicks, projection, stride, type GameSnapshot, type MagicEffect, type Point, type View } from '../world.ts'
import { alongPath, measurePath } from '../spell-path.ts'
import { groundOffset, iceBoulders, moteSize, moteX, sigilSize, sigilX, type Mote, type Sigil } from './magic-tiles.ts'
import { abilityY } from './sheet.ts'
import type { Site } from './site-art.ts'

const tau = 2 * Math.PI
const clamp = (x: number) => Math.min(1, Math.max(0, x))
type MapFields = Pick<GameSnapshot, 'tick' | 'magic' | 'worldMagic' | 'summonTick'>
type MagicView = View & { zoom?: number }

// Overview sprites use the same local poses and clock, omitting subpixel debris.
export function drawMapMagic(view: MagicView, fields: readonly MagicEffect[], clock: number, reduced: boolean,
  effects: boolean, labels: number[], upperRight: Point) {
  const tick = Math.floor(clock)
  drawMagic(view, { tick, magic: fields }, [], clock - tick, 0, reduced, effects, labels, upperRight, undefined)
}

// Tactical footprints and warnings share the scaled label pass, underneath HP bars.
// The simulation sends one record per field, independent of how many troops it hits.
export function drawMagic(
  view: MagicView, now: GameSnapshot | MapFields, sites: readonly Site[], alpha: number, idleTicks: number, reduced: boolean,
  effects: boolean, labels: number[], upperRight: Point, origin: Point | undefined, density = 1,
  actor?: (x: number, y: number, u: number, v: number, width: number, height: number, feet: number) => void,
) {
  const tick = now.tick + alpha + idleTicks
  const ornaments = effects && !reduced
  const particles = ornaments && 'effects' in now
  // The overview strip has stars but no particle row. Keep the moving highlight legible at icon scale.
  const sparkSize = view.zoom ? 11 / view.zoom : 14
  const phase = ornaments ? (now.summonTick === undefined ? tick : now.summonTick + alpha) / 7 : 0
  // Signed screen dimensions mirror a painted streak without changing its atlas address.
  function stamp(kind: Sigil | Mote, x: number, y: number, width: number, height: number) {
    const left = Math.round((x - width / 2) * density) / density
    const top = Math.round((y - height / 2) * density) / density
    if (Math.abs(width) < 1 || Math.abs(height) < 1 || Math.min(left, left + width) >= view.w ||
      Math.min(top, top + height) >= view.h || Math.max(left, left + width) <= 0 || Math.max(top, top + height) <= 0) return
    if (kind in moteX) labels.push(left, top, moteX[kind as Mote], -abilityY - sigilSize, width, height, moteSize, moteSize)
    else labels.push(left, top, sigilX[kind as Sigil], -abilityY, width, height, sigilSize, sigilSize)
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
    drift('ember', x, y, radius * .57, 34)
  }
  // Stagger the lifetimes so each plume loops without jumping at its seam.
  function drift(kind: Mote, x: number, y: number, radius: number, lift: number) {
    if (!particles) return
    for (let i = 0; i < 6; i++) {
      const t = (phase * .24 + i * .38) % 1
      const a = i * tau / 6 + t * .85
      const size = (i % 2 ? 18 : 25) * Math.sin(Math.PI * t)
      stamp(kind, x + Math.cos(a) * radius, y + Math.sin(a) * radius * projection - t * lift, size, size)
    }
  }
  function scatter(kind: Mote, x: number, y: number, radius: number, t: number) {
    if (!particles || t <= 0 || t >= 1) return
    for (let i = 0; i < 8; i++) {
      const a = i * tau / 8 + .32
      const distance = radius * (.26 + .74 * t)
      const height = 4 * t * (1 - t) * (18 + 11 * (i % 3))
      const size = (20 + 4 * (i % 3)) * Math.sin(Math.PI * t)
      stamp(kind, x + Math.cos(a) * distance, y + Math.sin(a) * distance * projection - height,
        Math.cos(a) < 0 ? -size : size, size)
    }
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
          scatter('ember', x, y, r, impact)
        }
        break
      }
      case 'healing':
      case 'resurrection':
      case 'shockWave': {
        const rise = kind === 'resurrection'
        const size = r * wave * (rise ? 1 : kind === 'shockWave' ? 2.45 : 2)
        mark(kind === 'healing' ? 'grace' : rise ? 'void' : 'ice', x, y, r * wave)
        if (kind === 'shockWave') {
          stamp(kind, x, y - size * .15, size, size)
          scatter('shard', x, y, r * 1.1, progress)
        } else {
          grounded(kind, x, y, size)
          sparks(x, y - 36 * progress, r * wave * .78, 6)
          drift(rise ? 'feather' : 'cross', x, y, r * wave * .62, 64)
          if (!rise) scatter('leaf', x, y, r, progress)
        }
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
          const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d * projection
          grounded(kind, tx + h * .6, ty - h, size)
          if (ornaments && t > .72) {
            const flash = 27 * Math.sin(Math.PI * (t - .72) / .28)
            stamp('star', tx, ty, flash, flash)
          }
        }
        break
      }
      case 'giantsFist': {
        const contact = fistImpactTick(field)
        const drop = reduced ? 0 : clamp((contact - tick) / (contact - field.tick))
        const size = 2.1 * r * Math.min(1, 3 * (1 - progress))
        mark(drop ? 'warn' : 'fire', x, y, r)
        if (!drop && ornaments) {
          const cracks = size * 1.6
          stamp('fissures', x, y - cracks * .07, cracks, cracks)
        }
        stamp(kind, x, y - size * .24 - drop ** 2 * 90, size, size)
        scatter('rock', x, y, r * 1.6, (tick - contact) / (field.until - contact))
        break
      }
      case 'iceWall': {
        if (!end) break
        const path = field.path ?? [field, end]
        const { length } = measurePath(path)
        const n = Math.min(32, Math.max(1, Math.ceil(length / (r * 1.55))))
        const rise = reduced ? 1 : clamp(age / 6)
        const height = Math.round(sigilSize * (.35 + .65 * rise))
        for (let i = 0; i <= n; i++) {
          const point = alongPath(path, length * i / n)
          const px = cx + point.x, feet = cy + point.y * projection
          const boulder = iceBoulders[i % iceBoulders.length]
          // Reveal the crown first. The base sorts against troops at the contact point.
          if (actor) actor(Math.round((px - sigilSize / 2) * density) / density,
            Math.round((feet + sigilSize * (.5 - groundOffset) - height) * density) / density,
            sigilX[boulder], abilityY, sigilSize, height, feet)
          else grounded(boulder, px, feet, height)
          if (particles && i % 3 === 0) {
            const lift = (phase * .28 + i * .21) % 1
            const shard = 13 * Math.sin(lift * Math.PI)
            stamp('shard', px, feet - height * .35 - lift * 19, shard, shard)
          }
        }
        if (ornaments) {
          const t = .5 - .5 * Math.cos(age * Math.PI / 45)
          const crest = alongPath(path, length * t)
          const shine = sparkSize * (.85 + .15 * Math.cos(age * .4))
          stamp('star', cx + crest.x, cy + crest.y * projection - r * 1.75, shine, shine)
        }
        break
      }
      case 'protectiveDome': {
        const size = r * 2.54 * (reduced ? 1 : .6 + .4 * clamp(age / 7))
        mark('ice', x, y, r)
        grounded(kind, x, y, size)
        // Each glint follows a meridian from the equator to the crown.
        if (ornaments) for (let i = 0; i < 6; i++) {
          const t = (age / 56 + i * .38) % 1
          const a = i * tau / 6 + phase * .16
          const radius = size * .375 * Math.cos(t * Math.PI / 2)
          const lift = size * .325 * Math.sin(t * Math.PI / 2)
          const glint = 19 * Math.sin(t * Math.PI)
          stamp('star', x + radius * Math.cos(a), y + radius * Math.sin(a) * projection - lift, glint, glint)
        }
        break
      }
      case 'tornado': {
        const size = r * (2.12 + .12 * Math.sin(phase * 2))
        mark('ice', x, y, r)
        stamp(kind, x + 5 * Math.sin(phase * 3), y - size * .39, size, size)
        if (particles) for (let i = 0; i < 6; i++) {
          const t = (age / 27 + i / 6) % 1
          const a = t * tau * 1.4 + i * 2
          const distance = r * (.36 + .78 * t)
          const rock = (14 + i * 3) * Math.sin(Math.PI * t)
          stamp('rock', x + distance * Math.cos(a), y + distance * Math.sin(a) * projection - size * .72 * t, rock, rock)
        }
        break
      }
      case 'earthquake': {
        mark('fire', x, y, r)
        const pulse = (age % 15) / 15
        if (ornaments) mark('fire', x, y, r * pulse)
        const size = r * (.65 + .5 * wave)
        stamp(kind, x + Math.sin(phase * 6) * 4, y - size * .1, size, size)
        // Structural damage arrives in four successive shocks.
        scatter('rock', x, y, r, pulse)
        break
      }
      case 'portal':
      case 'timeStop': {
        // Leave the field open for aiming troops after the spell materializes.
        const open = reduced ? 1 : clamp(age / 16)
        const size = (kind === 'portal' ? 96 : 118) * (1 - .5 * open)
        mark(kind === 'portal' ? 'void' : 'ice', x, y, r)
        grounded(kind, x, y - r * projection * open, size)
        if (kind === 'portal') {
          sparks(x, y, r, 6)
          drift('glint', x, y, r * .7, 37)
        } else if (ornaments) {
          // A single circuit of the dial counts down the remaining freeze.
          for (let i = 0; i < (particles ? 4 : 1); i++) {
            const a = (progress - .25 - i / 48) * tau
            const size = particles ? 32 - i * 5 : sparkSize
            stamp(particles ? 'jewel' : 'star', x + r * Math.cos(a), y + r * Math.sin(a) * projection, size, size)
          }
        }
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

  if (!('effects' in now)) return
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
        drift('feather', x, y, r * .8, 41)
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
            if (particles && !j) {
              const t = (phase * .37 + i * .63) % 1
              const mote = 22 * Math.sin(t * Math.PI)
              stamp(breath ? 'ember' : 'feather', cx + dx * t * 19, cy - lift - t * 34, mote, mote)
            }
          }
        }
        if (ornaments && kind === 'judgment') {
          const reach = r * progress
          stamp('star', x + dx * reach, y + dy * reach * projection - 11, 33, 45)
        }
        break
      }
      case 'pillar': {
        const size = 215 * (reduced ? 1 : Math.min(1, 5 * (1 - progress)))
        mark('gold', x, y, r)
        grounded(kind, x, y, size)
        scatter('feather', x, y, r, progress)
        sparks(x, y - progress * size * .62, (1 - progress) * r * .52, 4)
        break
      }
      case 'quake':
      case 'fissures': {
        const size = r * (kind === 'quake' ? 2 * (1 - (1 - progress) ** 3) : 1.5 + .08 * Math.sin(phase * 2))
        stamp(kind, x, y - size * .07, size, size)
        mark('fire', x, y, r)
        if (kind === 'quake') scatter('rock', x, y, r, progress)
        else drift('ember', x, y, r * .5, 32)
        break
      }
      case 'harvest':
        grounded(kind, x, y - 25 * progress, 2 * r)
        if (particles) stamp('glint', x, y - 25 * progress - r, 14, 14)
        break
      case 'infernalGate': {
        const size = r * (2.8 + .16 * Math.sin(phase * 3))
        mark('fire', x, y, r)
        stamp(kind, x, y - size * .38, size, size)
        drift('ember', x, y, r, 62)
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
