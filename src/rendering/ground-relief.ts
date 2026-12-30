import { mix } from '../generation/campaign-base.ts'
import type { WorldSurface } from '../generation/world-network.ts'
import { projection } from '../world-core.ts'
import type { Grain } from './contour.ts'
import { glowingRift, reliefArt, type Polygon } from './relief-art.ts'
import { surface } from './surface.ts'

// Sample the whole feature even if the tile contains only its tip. The final
// material mask keeps the sculpted edges off roads, beaches and lava pools.
export function reliefSite(world: WorldSurface, x: number, py: number) {
  const y = py / projection
  const { relief, water } = world
  const z = relief.elevation(x, y), wet = water.wetness(x, y, z)
  if (wet > -14) return 0
  const heat = relief.inferno(x, y)
  if (heat > .74) return world.fire(x, y, heat, wet) < -10 ? surface.ash : 0
  if (heat > .43 || relief.temperature(x, y, z) < .15) return 0
  if (heat > .27 || relief.moisture(x, y, z) < .29) return surface.desert
  return relief.vegetation(x, y) < .4 ? surface.meadow : 0
}

function tint(a: number, b: number, t: number) {
  return Math.round((a >> 16) * (1 - t) + (b >> 16) * t) << 16
    | Math.round((a >> 8 & 255) * (1 - t) + (b >> 8 & 255) * t) << 8
    | Math.round((a & 255) * (1 - t) + (b & 255) * t)
}

// A small repeating grain on the finest grid gives every layer the same
// broken edges. Cache only the texture, never whole world features.
const textures = new WeakMap<Grain, { edge: Float32Array, shade: Int8Array }>()

function reliefTexture(noise: Grain) {
  const cached = textures.get(noise)
  if (cached) return cached
  const edge = new Float32Array(256 * 256), shade = new Int8Array(edge.length)
  for (let k = 0; k < edge.length; k++) {
    const x = (k & 255) / 4, y = (k >> 8) / 4
    edge[k] = .66 * noise(x / 4 + 91, y / 2) + .32 * noise(x * .82, y * 1.38) + .27 * noise(x * 2.7, y * 2.9)
    const grain = .55 * noise(x / 5, y / 2) + .25 * noise(x / 1.6, y / .74) + .2 * noise(x * 2.4, y * 3.1)
    shade[k] = grain < -.23 ? -1 : grain > .2 ? 1 : 0
  }
  const texture = { edge, shade }
  textures.set(noise, texture)
  return texture
}

function mirroredSample(position: number) {
  const offset = position * 4 & 511
  return offset < 256 ? offset : 511 - offset
}

function outcrop(image: ImageData, left: number, top: number, step: number, noise: Grain,
  cx: number, cy: number, seed: number, material: number, mask: (i: number, j: number) => number) {
  const ash = material === surface.ash, grass = material === surface.meadow
  const glow = ash && glowingRift(seed)
  const scale = (.65 + mix(seed + 9) % 50 / 100) * (ash && !glow ? .76 : 1)
  const contrast = glow ? 1 : ash ? .81 : grass ? .54 : .58
  const shadow = ash ? 0x3c2332 : grass ? 0x526132 : 0x845134
  const light = ash ? 0xc67355 : grass ? 0xd9e67c : 0xf5d194
  let state = mix(seed + 789)
  const random = () => (state = mix(state + 11)) / 4294967296
  const direction = random() > .5 ? 1 : -1
  const slope = (random() - .5) * (ash ? .61 : .38)
  const sx = (.62 + random() * .65) * direction * scale
  const sy = (.84 + random() * .44) * (glow ? 1 : .71) * (.5 + .5 * scale)
  const { width, height, data } = image
  const reach = 93 * Math.abs(sx), rise = 33 * sy + reach * Math.abs(slope) + 4
  if (cx + reach < left || cx - reach > left + width * step || cy + rise < top || cy - rise > top + height * step) return
  const { edge, shade } = reliefTexture(noise)

  // Scan along the short axis. Only the narrow spans inside each band need
  // grain and lighting, even when a long crack crosses the tile diagonally.
  const cuts: number[] = []
  const polygon: Polygon = (points, color, alpha, roughness, weathered) => {
    let west = Infinity, east = -Infinity
    for (const [x] of points) {
      west = Math.min(west, cx + sx * x)
      east = Math.max(east, cx + sx * x)
    }
    const start = Math.max(0, Math.ceil((west - left) / step))
    const end = Math.min(width, Math.floor((east - left) / step) + 1)
    const margin = 1.25 * roughness
    for (let i = start; i < end; i++) {
      const x = left + i * step, u = (x - cx) / sx
      const base = cy + slope * (x - cx)
      cuts.length = 0
      for (let a = points.length - 1, b = 0; b < points.length; a = b, b++) {
        const [ax, ay] = points[a], [bx, by] = points[b]
        if ((ax > u) === (bx > u)) continue
        cuts.push(base + sy * (ay + (by - ay) * (u - ax) / (bx - ax)))
      }
      if (!cuts.length) continue
      if (cuts.length > 2) cuts.sort((a, b) => a - b)
      else if (cuts[0] > cuts[1]) [cuts[0], cuts[1]] = [cuts[1], cuts[0]]
      const north = cuts[0], south = cuts[cuts.length - 1]
      const first = Math.max(0, Math.ceil((north - margin - top) / step))
      const last = Math.min(height, Math.ceil((south + margin - top) / step))
      for (let j = first; j < last; j++) {
        if (mask(i, j) !== material) continue
        const y = top + j * step
        const sample = mirroredSample(y) * 256 + mirroredSample(x)
        const v = y + roughness * edge[sample]
        if (v < north || v >= south) continue
        let band = 1
        while (band < cuts.length && cuts[band] <= v) band++
        if (band % 2 === 0) continue
        let ink = color
        if (weathered) {
          if (shade[sample] < 0) ink = tint(color, shadow, .25)
          if (shade[sample] > 0) ink = tint(color, light, .18)
        }
        const k = (j * width + i) * 4
        const rgb = tint(data[k] << 16 | data[k + 1] << 8 | data[k + 2], ink, alpha * contrast)
        data[k] = rgb >> 16
        data[k + 1] = rgb >> 8 & 255
        data[k + 2] = rgb & 255
      }
    }
  }
  reliefArt(material, seed, step, random, polygon)
}

export function paintGroundRelief(image: ImageData, left: number, top: number, step: number, seed: number, noise: Grain,
  site: (x: number, y: number) => number, mask: (i: number, j: number) => number) {
  const right = left + image.width * step, bottom = top + image.height * step
  const dx = 222, dy = 123, reach = 136, rise = 78
  for (let row = Math.floor((top - rise) / dy); row * dy <= bottom + rise; row++) {
    for (let col = Math.floor((left - reach) / dx); col * dx <= right + reach; col++) {
      const hash = mix(seed ^ Math.imul(col, 31271) ^ Math.imul(row, 104729))
      const chance = mix(hash + 3) % 100
      if (chance >= 36) continue
      const x = col * dx + 40 + mix(hash + 2) % 144, y = row * dy + 14 + mix(hash + 5) % 95
      if (x + reach < left || x - reach > right || y + rise < top || y - rise > bottom) continue
      const material = site(x, y)
      if (!material || material !== surface.ash && chance >= 16) continue
      if (site(x - 64, y) !== material || site(x + 64, y) !== material) continue
      outcrop(image, left, top, step, noise, x, y, hash, material, mask)
    }
  }
}
