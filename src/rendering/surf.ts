import { mix } from '../random.ts'
import { sparsePose } from './ambient-pose.ts'
import type { Accent } from './ambient-patches.ts'
import { worldTileApron as pad } from './atlas-tiles.ts'
import { surface, type surfaceGrid } from './surface.ts'

// Sample the same signed shoreline as the terrain painter. Each short stretch
// shares one direction and timing, including when a tile cuts through it.
export function surf(result: Accent[], west: number, north: number, grid: ReturnType<typeof surfaceGrid>,
  stride: number, pixels: Uint32Array, ground: Uint32Array, size: number) {
  const { wet, kind, elevation } = grid
  if (!kind.includes(surface.water)) return
  if (!kind.some(material => material !== surface.water)) return
  const side = (size - pad * 2) / 4
  const span = 16
  for (let y = Math.floor(north / span) * span; y < north + side; y += span) {
    for (let x = Math.floor(west / span) * span; x < west + side; x += span) {
      const col = x - west, row = y - north
      const center = (row + pad + span / 2) * stride + col + pad + span / 2
      const hash = mix(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ 0x693c)
      // Account for the 2:1 projection when projecting the shore normal back onto the water.
      const nx = wet[center - 6] - wet[center + 6]
      const ny = (wet[center - 6 * stride] - wet[center + 6 * stride]) / 2
      const norm = Math.hypot(nx, ny)
      if (!norm) continue
      const water = center - Math.round(9 * nx / norm) - Math.round(9 * ny / norm) * stride
      const inland = elevation[water] > 0
      const travel = (inland ? 8 : 16) + hash % 5
      const dx = Math.round(travel * nx / norm), dy = Math.round(travel * ny / (2 * norm))
      // Keep the sweep off bridges, crowns, altered ground and dry sand.
      function clear(at: number) {
        for (let s = 0; s <= travel; s++) {
          const p = at - Math.round(s * dy / travel) * size - Math.round(s * dx / travel)
          if (pixels[p] !== ground[p] || (pixels[p] & 255) > (pixels[p] >>> 16 & 255) + 28) return false
        }
        return true
      }
      const l = Math.max(0, col), t = Math.max(0, row)
      const r = Math.min(side, col + span), b = Math.min(side, row + span)
      const patch = sparsePose(size)
      for (let j = t; j < b; j++) for (let i = l; i < r; i++) {
        const k = (j + pad) * stride + i + pad
        const nw = wet[k], ne = wet[k + 1], sw = wet[k + stride], se = wet[k + stride + 1]
        if (Math.max(nw, ne, sw, se) <= 0 || Math.min(nw, ne, sw, se) > 5) continue
        const slope = Math.max(.25, Math.abs(ne - nw), Math.abs(sw - nw))
        const grain = mix(Math.imul(west + i, 71423) ^ Math.imul(north + j, 91009))
        for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
          const left = nw + (sw - nw) * v / 4
          const depth = left + (ne + (se - ne) * v / 4 - left) * u / 4
          const d = 4 * depth / slope - (grain & 3) * .35
          if (d < 1 || d > (inland ? 4 : 6) || d > 4 && (grain & 12) === 0) continue
          const at = (pad + j * 4 + v) * size + pad + i * 4 + u
          if (!clear(at)) continue
          const color = d < 2 ? 0xb0f2ffbe : d < 3.8 ? 0xffedffff : d < 5 ? 0xcce7ffbc : 0x996c9960
          patch.pixel(pad + i * 4 + u, pad + j * 4 + v, color)
        }
      }
      const pose = patch.crop()
      if (pose) result.push({ kind: 'surf', hash, dx, dy, ...pose })
    }
  }
}
