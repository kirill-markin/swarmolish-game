import type { LegendarySpell } from '../content/spells.ts'
import { preferences } from '../preferences.ts'
import { projection, type Point } from '../world.ts'
import { sigilSize, sigilX, type Sigil } from './magic-tiles.ts'
import { abilityY } from './sheet.ts'

const tau = 2 * Math.PI
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => 1 - (1 - clamp(x)) ** 3

// Fixed raster budget even when one scar spans several settlements. The camera
// transforms the effect with the land while the terrain worker paints the scar.
export function playDisaster(kind: LegendarySpell, center: Point, radius: number, stats: { count: number, duration: number }, sheet: ImageBitmap) {
  const plane = document.querySelector<HTMLElement>('#plane')!
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 576
  canvas.setAttribute('aria-hidden', 'true')
  const span = 2.56 * radius
  canvas.style.cssText = `position:absolute;pointer-events:none;z-index:5;image-rendering:pixelated;
    left:${center.x - span / 2}px;top:${center.y * projection - radius * 2.08}px;
    width:${span}px;height:${2.88 * radius}px`
  const context = canvas.getContext('2d')!
  context.imageSmoothingEnabled = false
  context.translate(256, 416)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || !preferences.effects
  plane.append(canvas)
  const started = performance.now()
  const period = reduced ? 950 : stats.duration * 1000
  let frame = -1
  function stamp(name: Sigil, x: number, y: number, w: number, h: number, opacity: number) {
    if (opacity <= 0 || w < 1 || h < 1) return
    context.globalAlpha = clamp(opacity)
    context.drawImage(sheet, sigilX[name], abilityY, sigilSize, sigilSize, Math.round(x - w / 2), Math.round(y - h / 2), w, h)
  }
  function ring(name: Sigil, size: number, opacity: number) {
    stamp(name, 0, 0, size, size * projection, opacity)
  }
  function render(time: number) {
    const elapsed = Math.max(0, time - started)
    if (elapsed >= period || !canvas.isConnected) {
      canvas.remove()
      return
    }
    requestAnimationFrame(render)
    const next = Math.floor(elapsed * 24 / 1000)
    if (frame === next) return
    const first = frame < 0
    frame = next
    canvas.style.opacity = String(clamp(5 * (1 - elapsed / period)))
    if (reduced && !first) return
    const t = reduced ? .47 : elapsed / period
    context.clearRect(-256, -416, canvas.width, canvas.height)
    if (kind === 'moonfall') {
      const travel = clamp(t / .23)
      const wave = clamp((t - .23) / .77)
      const r = 200 * ease(wave * 2)
      if (travel < 1) {
        ring('void', 435, .6)
        const size = 100 + 180 * travel
        stamp('moon', 0, -350 + 310 * travel ** 2, size, size, 1)
      } else {
        ring('ice', r * 2.2, 1)
        stamp('star', 0, 0, 340, 300, 1 - 5 * wave)
        for (let i = 0; i < 20; i++) {
          const a = i * tau / 20
          const height = (1 - wave) * (80 + 45 * Math.sin(i * 2.4))
          stamp('wave', Math.sin(a) * r, Math.cos(a) * r * projection - height / 3, 74, height, 1 - wave)
        }
        stamp('spout', 0, -120 * Math.sin(wave * Math.PI), 200 * (1 - wave), 340 * Math.sin(wave * Math.PI), 1 - wave)
      }
    } else if (kind === 'blackHole') {
      const scale = ease(t * 4) * clamp((1 - t) * 5)
      const size = 145 * scale
      ring('void', 430 * scale, .9)
      for (let i = 0; i < 34; i++) {
        const d = 210 * (1 - (i * .39 + t * 1.8) % 1) * scale
        const a = i * 2.4 + t * 12 - d * .016
        stamp(i % 3 ? 'stone' : 'soul', Math.cos(a) * d, Math.sin(a) * d * projection - (210 - d) * .26, 13, 14, 1)
      }
      stamp('eclipse', 0, -size / 3, size, size, 1)
      stamp('vortex', 0, -size / 3, size * 1.9, size * .3, .92)
      stamp('star', 0, 0, 210, 180, 1 - Math.abs(t - .96) * 20)
    } else if (kind === 'armageddon') {
      ring('warn', 430, .76)
      for (let i = 0; i < stats.count; i++) {
        const age = t - i / stats.count * .76
        if (age < 0 || age > .36) continue
        const distance = 172 * Math.sqrt((i * .618 + .5) % 1)
        const x = Math.cos(i * 2.4) * distance, y = Math.sin(i * 2.4) * distance * projection
        const elevation = 260 * clamp(1 - age / .14)
        if (elevation > 0) {
          stamp('meteor', x, y - elevation, 45, 99, 1)
        } else {
          const blast = 110 * ease((age - .14) * 15)
          stamp('cloud', x, y - blast * .35, blast, blast, 1 - (age - .15) * 5)
          stamp('flame', x, y - 25, 45, 56, 1)
        }
      }
    } else {
      const spread = ease(t * 3)
      ring('fire', spread * 450, 1)
      ring('crack', spread * 430, .7)
      stamp('star', 0, 0, 510, 300, 1 - t * 5)
      const height = ease(t * 1.7) * 253
      stamp('flame', 0, -height * .5, 96, height * 1.2, 1 - .5 * t)
      for (let i = 0; i < 10; i++) {
        const a = i * tau / 10
        stamp('cloud', 104 * Math.cos(a) * spread, -height + 32 * Math.sin(a) * spread, 124 * spread, 114 * spread, 1)
      }
      stamp('cloud', 0, -height - 29, 198 * spread, 169 * spread, 1)
      ring('gold', 425 * ease(t * 1.8), 1 - t)
    }
  }
  requestAnimationFrame(render)
}
