import type { LegendarySpell } from '../content/spells.ts'
import { preferences } from '../preferences.ts'
import { projection } from '../world-core.ts'
import type { Point } from '../world.ts'

// Cell index and vertical contact point, shared with the atlas baker.
const tall = 3 / 4, low = 5 / 8, middle = 1 / 2
export const disasterCells = {
  armageddon: [0, tall], blackHole: [1, middle], cataclysm: [2, tall], moonfall: [3, tall],
  meteor: [4, middle], strike: [5, low], fireball: [6, low], smoke: [7, low],
  core: [8, middle], disk: [9, middle], arch: [10, middle], column: [11, middle],
  flash: [12, low], plume: [13, tall], ash: [14, tall], dust: [15, middle],
  moon: [16, middle], splash: [17, low], breaker: [18, low], ripples: [19, middle],
} as const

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

  function stamp(name: keyof typeof disasterCells, x: number, y: number, size: number, opacity: number) {
    if (opacity <= 0 || size < 1) return
    const [n, anchor] = disasterCells[name]
    const columns = n < 4 ? 2 : 4
    const side = sheet.width / columns
    const u = n % columns * side
    const v = n < 4 ? Math.floor(n / 2) * side : sheet.width + Math.floor((n - 4) / 4) * side
    context.globalAlpha = clamp(opacity)
    context.drawImage(sheet, u, v, side, side, Math.round(x - size / 2), Math.round(y - size * anchor), Math.round(size), Math.round(size))
  }

  function moonfall(t: number) {
    const fall = clamp(t / .23)
    const wave = clamp((t - .23) / .77)
    const r = 178 * ease(wave * 1.5)
    stamp('ripples', 0, 0, 260 * fall + r, 1)
    if (fall < 1) {
      stamp('moon', 0, -360 + 223 * fall ** 2, 116 + 249 * fall ** 2, fall * 8)
      return
    }
    stamp('moonfall', 0, 100 * wave ** 2, 466, 2 - 3.8 * wave)
    stamp('splash', 0, -85 * Math.sin(Math.PI * clamp(2 * wave)), 330 * ease(wave * 6), 1 - wave * 2)
    for (const direction of [-1, 1]) {
      context.save()
      context.scale(direction, 1)
      stamp('breaker', -r, 0, 166, ease(wave * 4))
      context.restore()
    }
  }

  function blackHole(t: number) {
    const scale = ease(t * 4) * clamp((1 - t) * 5)
    context.save()
    context.translate(0, -58 * scale)
    // Undo the painted disk's 292 × 205 footprint before rotating in the ground plane.
    context.scale(1, projection)
    context.rotate(t * tau * 2)
    context.scale(1, 292 / 205)
    stamp('disk', 0, 0, 440 * scale, .85)
    context.restore()
    stamp('core', 0, -58 * scale, 382 * scale, 1)
    stamp('blackHole', 0, -58 * scale, 450 * scale, Math.min(t * 6, (1 - t) * 6))
    for (let i = 0; i < 16; i++) {
      const age = (i * .39 + t * 1.8) % 1
      const d = 221 * (1 - age) * scale
      const a = i * 2.4 + t * 12 - d * .016
      const x = Math.cos(a) * d, y = Math.sin(a) * d * projection - 58 * age * scale
      stamp(i % 3 ? 'column' : 'arch', x, y, 100 * (1 - age) * scale, age * 10)
    }
  }

  function armageddon(t: number) {
    for (let i = 0; i < stats.count; i++) {
      const age = t - i / stats.count * .76
      if (age < 0 || age > .36) continue
      const distance = 172 * Math.sqrt((i * .618 + .5) % 1)
      const x = Math.cos(i * 2.4) * distance, y = Math.sin(i * 2.4) * distance * projection
      const size = i % 4 === 0 ? 168 : 106
      if (age < .14) {
        const travel = 1 - (age / .14) ** 1.5
        stamp('meteor', x + size * .26 + Math.min(180, 246 - x - size * .65) * travel,
          y - size * .24 - Math.min(290, 406 + y - size * .6) * travel, size, age * 25)
      } else {
        const blast = (age - .14) / .22
        const phase = blast < .2 ? 'strike' : blast < .58 ? 'fireball' : 'smoke'
        stamp(phase, x, y, size, 2.4 * (1 - blast))
      }
    }
  }

  function cataclysm(t: number) {
    const spread = ease(t * 3)
    const phase = t < .13 ? 'flash' : t < .28 ? 'plume' : t < .64 ? 'cataclysm' : 'ash'
    const size = 460 * spread
    const d = 153 * ease(t * 1.4)
    for (let i = 0; i < 7; i++) {
      const a = tau * i / 7
      stamp('smoke', Math.cos(a) * d, Math.sin(a) * d * projection, 206 * spread, Math.sin(t * Math.PI))
    }
    stamp(phase, 0, -150 * Math.max(0, t - .64), size, 1)
    stamp('dust', 0, 0, 552 * ease(t * 2), 1 - t * 1.5)
  }
  const animate = { moonfall, blackHole, armageddon, cataclysm }[kind]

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
    context.clearRect(-256, -416, canvas.width, canvas.height)
    if (reduced) stamp(kind, 0, kind === 'blackHole' ? -58 : 0, 450, 1)
    else animate(elapsed / period)
  }
  requestAnimationFrame(render)
}
