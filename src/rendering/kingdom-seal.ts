import type { Race } from '../content/races.ts'
import { projection } from '../world-core.ts'
import type { Ceremony } from './kingdom-motion.ts'

const gold = ['#ad5827', '#ffbc3d', '#fffbd6']
const ice = ['#2661a5', '#71edff', '#f9ffff']
const fire = ['#a1285e', '#ff6935', '#fff39a']
const pearl = ['#97599d', '#f4bade', '#fffeeb']
const tau = Math.PI * 2
const clamp = (v: number) => Math.min(1, Math.max(0, v))

// The seal is a ground indicator. Quantize after projection so its facets and
// light trails stay on the canvas pixel grid as the camera changes scale.
export function kingdomSeal(ctx: CanvasRenderingContext2D, kind: Ceremony, race: Race, t: number) {
  const scale = ctx.canvas.width / 512
  const reveal = 1 - (1 - clamp(t * 3)) ** 3
  const fade = clamp((1 - t) * 3)
  const tint = race === 'humans' ? ice : fire
  const other = race === 'humans' ? fire : ice

  function jewel(x: number, y: number, size: number, height: number, color: string[]) {
    const cx = Math.round((256 + x) * scale), cy = Math.round((256 + y) * scale)
    const r = Math.round(size * scale * .78)
    if (!r) return
    const h = Math.round(height * scale)
    const alpha = ctx.globalAlpha
    const light = cy - h
    // A diamond cap catches light on the left. Front faces taper into a point.
    for (let j = 0; j < r; j++) {
      const v = 1 - j / r
      const top = Math.ceil((r - j) * projection)
      const bottom = Math.round((r + h) * v)
      ctx.globalAlpha = alpha * .2
      ctx.fillStyle = color[1]
      ctx.fillRect(cx + j, light - top * 2, 1, bottom + top * 3)
      ctx.fillRect(cx - j - 1, light - top * 2, 1, bottom + top * 3)
      ctx.globalAlpha = alpha * .82
      ctx.fillRect(cx - j - 1, light + top, 1, bottom - top)
      ctx.fillStyle = color[0]
      ctx.fillRect(cx + j, light + top, 1, bottom - top)
      ctx.globalAlpha = alpha
      ctx.fillStyle = color[2]
      ctx.fillRect(cx - j - 1, light - top, 1, top * 2)
      ctx.fillStyle = color[1]
      ctx.fillRect(cx + j, light - top, 1, top * 2)
    }
    ctx.fillStyle = color[2]
    if (r > 1) ctx.fillRect(cx - 1, light - 2 * r, 1, h + 3 * r)
    ctx.fillRect(cx - r * 2, light, 4 * r, 1)
  }

  ctx.globalAlpha = fade
  if (kind === 'depart' || kind === 'teleport') {
    // Spiral the same stones up from the origin and down onto the landing.
    const travel = kind === 'depart' ? t : 1 - t
    for (let i = 0; i < 16; i++) {
      const phase = i / 16
      const lift = clamp(1.6 * travel - .6 * phase)
      const angle = tau * (phase + .6 * lift)
      const radius = 145 - 100 * lift
      ctx.globalAlpha = (1 - lift) * fade
      jewel(Math.cos(angle) * radius, Math.sin(angle) * radius * projection - 163 * lift,
        i % 2 ? 5 : 10, 4 + 30 * lift, i % 2 ? pearl : ice)
    }
  } else if (kind === 'ally') {
    const gap = 152 - 80 * (1 - (1 - clamp(t * 2)) ** 3)
    for (let i = -4; i <= 4; i++) {
      const join = clamp(5 * t - (4 - Math.abs(i)) * .45)
      jewel(i * gap / 4, 76 - (4 - Math.abs(i)) * 4 + 5 * Math.sin(i - t * tau), 10 * join, 9 * join, i < 0 ? ice : i > 0 ? fire : gold)
    }
  } else if (kind === 'secondLife') {
    // Unfurl two fans of light, lifting the inner feathers first.
    for (const sign of [-1, 1]) for (let i = 0; i < 7; i++) {
      const open = clamp(4 * t - i * .12)
      const y = 27 - (56 + i * 7) * open - 48 * t * t
      jewel(sign * (36 + 20 * i) * open, y, (16 - i) * open, (8 + 5 * i) * open, i % 2 ? gold : pearl)
    }
  } else if (kind === 'capital' || kind === 'convert') {
    for (let i = 0; i < 20; i++) {
      const phase = i / 20
      const crown = kind === 'capital'
      const angle = tau * (phase + (crown ? .05 : t * .45))
      const size = i % 2 ? 5 : 11
      const height = crown ? (i % 2 ? 8 : i % 4 ? 24 : 42) + 4 * Math.sin(angle * 4 + t * tau) : 14 + 10 * Math.sin(angle * 2)
      const color = crown ? gold : phase < t ? tint : other
      const r = 196 * (crown ? reveal : .73 + .27 * Math.cos(t * tau))
      jewel(Math.cos(angle) * r, Math.sin(angle) * r * projection, size * reveal, height * reveal, color)
    }
  } else {
    // Grow a luminous keep along the four ground axes.
    for (let i = 0; i < 4; i++) {
      const dx = Math.cos(i * tau / 4), dy = Math.sin(i * tau / 4)
      for (let j = 0; j < 8; j++) {
        const rise = clamp(4 * t - Math.min(j, 8 - j) * .22)
        const a = 192 - j * 24, b = j * 24
        const x = a * dx - b * dy, y = (a * dy + b * dx) * projection
        const height = j ? 4 + 8 * Math.max(0, Math.sin(j - t * tau * 2)) : kind === 'raise' ? 45 : 24
        const lift = kind === 'autoFound' ? 80 * (1 - rise) : 0
        jewel(x, y - lift, (j ? 5 : 13) * rise, height * rise, j ? gold : tint)
      }
    }
  }
}
