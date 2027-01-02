import { hitBy, type Scar } from '../generation/scars.ts'
import { mix } from '../random.ts'
import { disasterSparks } from './disaster-sparks.ts'
import { meteorFlight, meteorImpact, moonImpact } from './disaster-timing.ts'
import type { DisasterWindow } from './disaster-window.ts'
import { projection } from '../world-core.ts'
import type { Point } from '../world.ts'

export const disasterStages = 8
// Cell index and vertical contact point, shared with the atlas baker.
const tall = 3 / 4, low = 5 / 8, middle = 1 / 2
export const disasterCells = {
  armageddon: [0, tall], blackHole: [1, middle], cataclysm: [2, tall], moonfall: [3, tall],
  meteor: [4, middle], strike: [5, low], fireball: [6, low], smoke: [7, low],
  core: [8, middle], disk: [9, middle], arch: [10, middle], column: [11, middle],
  flash: [12, low], plume: [13, tall], ash: [14, tall], dust: [15, middle],
  moon: [16, middle], splash: [17, low], breaker: [18, low], ripples: [19, middle],
} as const

type Sparks = ReturnType<typeof disasterSparks>

const tau = 2 * Math.PI
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => 1 - (1 - clamp(x)) ** 3

export function disasterPainter(context: CanvasRenderingContext2D, sheet: ImageBitmap, detail: ImageBitmap,
  center: Scar, meteors: readonly Scar[], traces: readonly Point[]) {
  const { spell: kind, radius } = center
  const [row, anchor] = disasterCells[kind]
  const side = detail.width / disasterStages
  let detailScale = 1

  // Keep the large silhouette as a translucent backdrop when its source pixels
  // would obscure the local animation and terrain at inspection scale.
  function coverage(size: number, resolution: number) {
    return .25 + .75 * clamp((4.5 - size * detailScale / resolution) / 2.5)
  }

  function stamp(name: keyof typeof disasterCells, x: number, y: number, size: number, opacity: number) {
    if (opacity <= 0 || size <= 0) return
    const [n, pivot] = disasterCells[name]
    const columns = n < 4 ? 2 : 4
    const cell = sheet.width / columns
    const u = n % columns * cell
    const v = n < 4 ? Math.floor(n / 2) * cell : sheet.width + Math.floor((n - 4) / 4) * cell
    const cover = coverage(size, cell)
    context.globalAlpha = clamp(opacity) * (name === 'moon' || name === 'meteor' ? Math.max(.8, cover) : cover)
    context.drawImage(sheet, u, v, cell, cell, x - size / 2, y - size * pivot, size, size)
  }

  // Only the accretion disk wraps. An impact can reach its final tick
  // exactly, including when a camera move repaints the same frame.
  function action(x: number, y: number, size: number, phase: number, opacity: number) {
    if (opacity <= 0 || size <= 0) return
    const cursor = (kind === 'blackHole' ? phase % 1 : clamp(phase)) * disasterStages
    const current = Math.min(disasterStages - 1, Math.floor(cursor))
    const blend = kind === 'blackHole' || current === disasterStages - 1 ? 0 : clamp((cursor - current - .66) / .34)
    const left = x - size / 2, top = y - size * anchor
    const alpha = clamp(opacity) * coverage(size, side)
    context.globalAlpha = alpha * (1 - blend)
    context.drawImage(detail, current * side, row * side, side, side, left, top, size, size)
    if (!blend) return
    context.globalAlpha = alpha * blend
    context.drawImage(detail, (current + 1) * side, row * side, side, side, left, top, size, size)
  }

  // Seed spray and secondary eruptions in the ground plane. Only visit cells
  // under the viewport, even at maximum zoom inside a region-sized lake.
  function groundBursts(crop: DisasterWindow, t: number) {
    const water = kind === 'moonfall'
    const { x, y, w, h, scale } = crop
    // Crossfade neighboring octaves without drawing hundreds of tiny
    // resampled water plumes underneath the visible crest.
    for (let spacing = 80; spacing >= 1; spacing /= 2) {
      const pixels = scale * spacing
      const projected = detailScale * spacing
      const strength = clamp((projected - 168) / 88) * clamp((512 - projected) / 176)
      if (!strength) continue
      const stepY = pixels * projection
      const limit = Math.ceil(200 / spacing)
      const left = Math.max(-limit, Math.floor(x / pixels) - 2)
      const right = Math.min(limit, Math.ceil((x + w) / pixels) + 2)
      const top = Math.max(-limit, Math.floor(y / stepY) - 2)
      const bottom = Math.min(limit, Math.ceil((y + h) / stepY) + 4)
      for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
        const seed = mix((i + 256) * 1024 + j + 256 + spacing * 1048576)
        const px = (i + ((seed & 255) - 128) / 360) * spacing
        const py = (j + ((seed >>> 8 & 255) - 128) / 360) * spacing
        const d = Math.hypot(px, py) / 200
        if (d >= 1 || !hitBy(center, center.x + px * radius / 200, center.y + py * radius / 200)) continue
        // Front times invert Moonfall's cubic wave and Cataclysm's linear shock.
        const arrival = water ? (1 - Math.cbrt(1 - d)) / 1.5 : d / 2
        const age = t - arrival - .14 * (seed >>> 24) / 255
        if (age <= 0) continue
        const phase = age * ((water ? 2.8 : 1.65) + (seed & 31) / 36)
        if (!water && phase >= 1) continue
        const life = phase % 1
        const size = spacing * (.72 + (seed >>> 16 & 127) / 210)
        const opacity = strength * Math.min(1, life * 8, (1 - life) * 4) * (phase >= 1 ? .45 : .85)
        context.save()
        context.translate(px, py * projection)
        context.scale(seed & 0x800000 ? -1 : 1, 1)
        if (water) {
          if (phase > 1 && (seed & 2)) stamp('ripples', 0, 0, size * ease(life), opacity)
          else action(0, 0, size * (.75 + .25 * ease(life * 3)), life, opacity)
        } else {
          const y = -size * .14 * life ** 2
          if (seed % 5 === 0) action(0, y, size, life, opacity)
          else {
            stamp('fireball', 0, y, size * ease(life * 5), opacity * clamp(2 - 4 * life))
            stamp('smoke', 0, y, size * (1 + life * .4), opacity * clamp(4 * life - 1))
          }
        }
        context.restore()
      }
    }
  }

  function moonfall(t: number, crop: DisasterWindow, sparks: Sparks) {
    const fall = clamp(t / moonImpact)
    const wave = clamp((t - moonImpact) / (1 - moonImpact))
    const r = 200 * ease(wave * 1.5)
    stamp('ripples', 0, 0, 260 * fall + r, 1)
    if (fall < 1) {
      const y = -360 + 223 * fall ** 2, size = 116 + 249 * fall ** 2
      stamp('moon', 0, y, size, fall * 8)
      sparks.fall(0, y, size, fall, true)
      return
    }
    stamp('moonfall', 0, 100 * wave ** 2, 466, 2 - 3.8 * wave)
    stamp('splash', 0, -85 * Math.sin(Math.PI * clamp(2 * wave)), 330 * ease(wave * 6), 1 - wave * 2)
    action(0, 0, 390 * ease(wave * 6), wave, Math.sin(Math.PI * wave))
    for (const direction of [-1, 1]) {
      context.save()
      context.scale(direction, 1)
      stamp('breaker', -r * .88, 0, 166, ease(wave * 4))
      context.restore()
    }
    groundBursts(crop, wave)
    sparks.burst(0, 0, r, wave, true)
  }

  function blackHole(t: number, crop: DisasterWindow, sparks: Sparks) {
    const progress = clamp(t * 2)
    if (progress < 1) {
      context.save()
      context.scale(1, projection)
      context.rotate(progress * tau)
      context.fillStyle = '#ffe5ae'
      context.globalAlpha = 1
      const scale = 200 * (1 - progress) / radius
      const spark = Math.min(3, 2 / crop.scale)
      for (const point of traces) {
        context.fillRect((point.x - center.x) * scale - spark, (point.y - center.y) * scale - 2 * spark, 2 * spark, 4 * spark)
      }
      context.restore()
    }
    const scale = ease(t * 4) * clamp((1 - t) * 5)
    context.save()
    // Undo the painted disk's 292 × 205 footprint before rotating in the ground plane.
    context.scale(1, projection)
    context.rotate(t * tau * 2)
    context.scale(1, 292 / 205)
    stamp('disk', 0, 0, 485 * scale, .55)
    context.restore()
    const close = clamp(detailScale - .5)
    action(0, 0, 455 * scale, t * 6, 1)
    // Keep an inner current moving when the outer rim fills the screen.
    const inner = clamp((detailScale - 3) / 5)
    if (inner) {
      stamp('core', 0, 0, (62 + 4 * Math.sin(t * tau * 6)) * scale, inner)
      stamp('disk', 0, 0, 112 * scale, inner)
    }
    sparks.orbit(t, 192 * scale)
    for (let i = 0; i < 64; i++) {
      const age = (i * .39 + t * (i < 48 ? 1.8 : 3.5)) % 1
      const d = (i < 48 ? 221 : 60) * (1 - age) * scale
      const a = i * 2.4 + t * 12 + age ** 2 * tau
      const x = Math.cos(a) * d, y = Math.sin(a) * d * projection
      const size = i < 16 ? 100 : i < 48 ? 32 : 16
      const alpha = i < 16 ? 1 : i < 48 ? close : inner
      context.save()
      context.translate(x, y)
      context.rotate(a + age * tau)
      stamp(i % 3 ? 'column' : 'arch', 0, 0, size * (1 - age) * scale, alpha * clamp(age * 10))
      context.restore()
    }
  }

  function armageddon(t: number, _crop: DisasterWindow, sparks: Sparks) {
    for (let i = 0; i < meteors.length; i++) {
      const sinceImpact = t - meteorImpact(i, meteors.length)
      if (sinceImpact < -meteorFlight || sinceImpact > .22) continue
      const meteor = meteors[i]
      const x = (meteor.x - center.x) * 200 / radius, y = (meteor.y - center.y) * 200 * projection / radius
      const size = meteor.radius * 480 / radius
      if (sinceImpact < 0) {
        const age = sinceImpact + meteorFlight
        const travel = 1 - (age / meteorFlight) ** 1.5
        // The meteor can start well above the crop. Its light arrives first.
        const glow = clamp(age * 35) * (.8 - .55 * travel)
        stamp('dust', x, y, size * (.35 + .52 * travel), glow)
        if (detailScale > 3) stamp('dust', x, y, size * (.08 + .14 * travel), glow * clamp((detailScale - 3) / 4))
        const px = x + Math.min(180, 246 - x - size * .65) * travel
        const py = y - Math.min(290, 406 + y - size * .6) * travel
        stamp('meteor', px + size * .26, py - size * .24, size, age * 25)
        sparks.fall(px, py, size, age / meteorFlight, false)
      } else {
        const blast = sinceImpact / .22
        const opacity = 2.4 * (1 - blast)
        stamp('strike', x, y, size, 1 - blast * 5)
        stamp('fireball', x, y, size, Math.min(blast * 8, 2 - blast * 3))
        stamp('smoke', x, y - size * .21 * blast ** 2, size * (1 + blast * .2), Math.min(4 * blast - 1, opacity))
        action(x, y, size * (1 + .26 * ease(blast * 3)), blast, opacity)
        sparks.burst(x, y, size * .5, blast, false)
      }
    }
  }

  function cataclysm(t: number, crop: DisasterWindow, sparks: Sparks) {
    const front = clamp(t * 2)
    context.globalAlpha = clamp((1 - front) * 6)
    context.lineWidth = Math.min(9, 6 / crop.scale)
    context.strokeStyle = '#ffdb91'
    context.beginPath()
    context.ellipse(0, 0, 200 * front, 200 * projection * front, 0, 0, tau)
    context.stroke()
    const spread = ease(t * 3)
    const size = 460 * spread
    const d = 200 * front
    for (let i = 0; i < 7; i++) {
      const a = tau * i / 7
      stamp('smoke', Math.cos(a) * d, Math.sin(a) * d * projection, 206 * spread, Math.sin(t * Math.PI))
    }
    stamp('flash', 0, 0, size, 2 - t * 10)
    stamp('plume', 0, 0, size, Math.min(10 * t - 1, 2.8 - t * 10))
    action(0, -150 * Math.max(0, t - .64), size, (t - .18) / .67, Math.min(t * 10 - 1.8, 8.5 - t * 10))
    stamp('ash', 0, -150 * Math.max(0, t - .64), size, 10 * t - 7.5)
    stamp('dust', 0, 0, 552 * ease(t * 2), 1 - t * 1.5)
    groundBursts(crop, t)
    sparks.burst(0, 0, size * .5, t, false)
  }

  const animate = { moonfall, blackHole, armageddon, cataclysm }[kind]
  return (crop: DisasterWindow, t: number, reduced: boolean) => {
    const { w, h, scale, x, y } = crop
    detailScale = crop.detailScale
    context.resetTransform()
    context.clearRect(0, 0, w, h)
    context.imageSmoothingEnabled = false
    context.setTransform(scale, 0, 0, scale, -x, -y)
    if (reduced) stamp(kind, 0, 0, 450, 1)
    else animate(t, crop, disasterSparks(context, crop))
  }
}
