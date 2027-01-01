import { mix } from '../random.ts'
import { projection } from '../world-core.ts'
import type { DisasterWindow } from './disaster-window.ts'

const fire = ['#af4835', '#ff912b', '#fff2a1']
const light = ['#9a557f', '#ffb454', '#ffedb2']
const spray = ['#25728b', '#8bd5d3', '#fff9e0']

// Keep paths in the cast's coordinates. The camera only clips trails and
// chooses their raster width, so re-centering a crop never restarts a shower.
export function disasterSparks(ctx: CanvasRenderingContext2D, crop: DisasterWindow) {
  const { scale, detailScale, w, h } = crop
  const p = 1 / scale
  function streak(x: number, y: number, dx: number, dy: number, size: number, tint: string[], alpha: number) {
    const u = Math.round(x * scale), v = Math.round(y * scale)
    const margin = 12 * size
    if (u < crop.x - margin || u > crop.x + w + margin || v < crop.y - margin || v > crop.y + h + margin) return
    const length = Math.max(1, Math.hypot(dx, dy))
    const step = size / length
    ctx.globalAlpha = alpha
    for (let k = 6; k >= 0; k--) {
      const s = k > 3 ? size : size * 2
      ctx.fillStyle = tint[k > 3 ? 0 : k ? 1 : 2]
      ctx.fillRect(Math.round(u - k * step * dx) * p, Math.round(v - k * step * dy) * p, s * p, s * p)
    }
  }

  function orbit(t: number, radius: number) {
    const opacity = Math.min(1, (radius * detailScale - 310) / 400)
    if (opacity <= 0) return
    for (let i = 0; i < 240; i++) {
      const phase = (i * .618 + t * 1.4) % 1
      const angle = i * 2.4 + t * 7 + phase * phase * 14 + (mix(i) & 255) / 610
      const r = radius * (i % 4 ? .09 + .91 * (1 - phase) ** 2 : .04 + .24 * (1 - phase) ** 2)
      const dx = Math.cos(angle), dy = Math.sin(angle)
      const height = Math.sin(angle * 2 + i) * .065 * r
      streak(r * dx, r * dy * projection - height, -dy, dx * projection, i % 4 ? 1 : 2, light,
        opacity * Math.min(1, 8 * phase, 5 * (1 - phase)))
    }
  }

  function burst(x: number, y: number, radius: number, age: number, water: boolean) {
    const opacity = Math.min(1, (radius * detailScale - 180) / 320)
    if (opacity <= 0) return
    for (let i = 0; i < 180; i++) {
      const seed = mix(i + 73)
      const life = (age - (seed & 255) / 510) * 2
      if (life <= 0 || life >= 1) continue
      const angle = i * 2.4
      const dx = Math.cos(angle), dy = Math.sin(angle) * projection
      const reach = radius * (.1 + (seed >>> 8 & 255) / 320)
      const lift = radius * (.4 + (seed >>> 16 & 255) / 80)
      streak(x + dx * reach * life, y + dy * reach * life - lift * life * (1 - life),
        dx * reach, dy * reach - lift * (1 - 2 * life), i % 3 ? 1 : 2, water ? spray : fire,
        opacity * Math.min(1, life * 10, 5 * (1 - life)))
    }
  }

  // Pits travel with the falling rock, from broad gouges down to lit
  // chips. At high zoom, walk only the visible piece of the surface.
  function crust(x: number, y: number, radius: number, opacity: number, moon: boolean) {
    for (let count = 4; count <= 128; count *= 2) {
      const stride = radius * scale / count
      const spacing = radius * detailScale / count
      const weight = Math.min(1, (spacing - 36) / 40, (176 - spacing) / 72)
      if (weight <= 0) continue
      const left = Math.max(-count, Math.floor((crop.x - x * scale) / stride) - 1)
      const right = Math.min(count, Math.ceil((crop.x + w - x * scale) / stride) + 1)
      const top = Math.max(-count, Math.floor((crop.y - y * scale) / stride) - 1)
      const bottom = Math.min(count, Math.ceil((crop.y + h - y * scale) / stride) + 1)
      for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
        const seed = mix(count * 65536 + i * 256 + j)
        const u = i + (seed & 255) / 256, v = j + (seed >>> 8 & 255) / 256
        const depth = 1 - (u * u + v * v) / (count * count)
        if (depth <= 0) continue
        const a = Math.round(x * scale + stride * u), b = Math.round(y * scale + stride * v)
        const r = Math.max(1, Math.round(stride * (.02 + (seed >>> 16 & 15) / 180)))
        const s = Math.max(1, Math.round(r * (.5 + depth * .4)))
        ctx.globalAlpha = opacity * weight * Math.min(.38, depth)
        ctx.fillStyle = moon ? '#514254' : '#54283d'
        ctx.fillRect((a - r) * p, (b - Math.ceil(s / 2)) * p, 2 * r * p, s * p)
        ctx.fillRect((a - s) * p, (b - s) * p, 2 * s * p, 2 * s * p)
        ctx.fillStyle = moon ? '#f2deba' : '#ffae4c'
        ctx.fillRect(a * p, (b + s) * p, s * p, p)
        ctx.fillRect((a + r) * p, b * p, p, Math.ceil(s / 2) * p)
      }
    }
  }

  function fall(x: number, y: number, size: number, t: number, moon: boolean) {
    const opacity = Math.min(1, (size * detailScale - 370) / 520, t * 7)
    if (opacity <= 0) return
    crust(x, y, size * (moon ? .33 : .105), opacity, moon)
    for (let i = 0; i < 140; i++) {
      const phase = (mix(i) / 4294967296 + t * 2) % 1
      const angle = i * 2.4
      const dx = Math.cos(angle), dy = Math.sin(angle)
      const spread = moon ? .34 + phase * .11 : .125 + phase * .06
      const u = dx * spread + (moon ? 0 : .57 * phase)
      const v = dy * spread - phase * .5
      streak(x + size * u, y + size * v, moon ? dx * .25 : 1, -1, i % 4 ? 1 : 2, moon ? light : fire,
        opacity * Math.min(1, phase * 10, 2 * (1 - phase)))
    }
  }

  return { orbit, burst, fall }
}
