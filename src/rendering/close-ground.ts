import { mix } from '../generation/campaign-base.ts'
import { worldTileApron } from './atlas-tiles.ts'
import { paint } from './contour.ts'
import { pixels } from './pixels.ts'

// A cell owns its marks at both resolutions, including the apron of the next tile.
// Sample a quarter-pixel grid even at 2x so stems, chips and ripples stay put.
export function closeGround(source: ImageData, left: number, top: number, scale: number,
  depth: Float32Array, refine: Uint8Array, roadAt: (x: number, py: number, k: number) => number | undefined,
  paintLayers: (layer: () => OffscreenCanvasRenderingContext2D, left: number, top: number,
    width: number, height: number, step: number) => void) {
  const size = (source.width - 2 * worldTileApron) * scale + 2 * worldTileApron
  const pad = worldTileApron / scale
  const start = worldTileApron - pad
  left += start
  top += start
  const { canvas, ctx } = pixels(size, size)
  const output = ctx.createImageData(size, size)
  const data = output.data
  // Keep the native silhouettes above all destination-grid ground marks.
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, size, size)
  for (let j = 0; j < size / scale; j++) {
    const row = (j + start) * source.width + start
    for (let i = 0; i < size / scale;) {
      if (depth[row + i] === -Infinity) {
        i++
        continue
      }
      const from = i++
      while (i < size / scale && depth[row + i] !== -Infinity) i++
      ctx.rect(from * scale, j * scale, (i - from) * scale, scale)
    }
    for (let i = 0; i < size / scale; i++) {
      const k = 4 * (row + i)
      const r = source.data[k], g = source.data[k + 1], b = source.data[k + 2]
      const x = left + i, y = top + j
      const road = refine[row + i] && depth[row + i] === -Infinity
      const hash = mix(Math.imul(x, 73856093) ^ Math.imul(y, 19349663))
      const grass = g > r && g > b
      const water = b > r + 18 && b > g
      const hot = r > g * 1.8 && r > 110
      const fleck = hash & 31
      for (let v = 0; v < scale; v++) {
        for (let u = 0; u < scale; u++) {
          if (road) {
            const color = roadAt(x + u / scale, y + v / scale, row + i)
            if (color !== undefined) {
              paint(output, i * scale + u, j * scale + v, color)
              continue
            }
          }
          const a = u * 4 / scale, c = v * 4 / scale
          const at = ((j * scale + v) * size + i * scale + u) * 4
          let light = 0
          if (grass && fleck < 3) {
            // Paired blades, with a warm tip and a shadow at the root.
            const stem = hash & 32 ? 2 : 1
            if (a === stem || a === 2 && c >= 2 || a === 0 && c === 1) light = c < 2 ? 14 : -11
          } else if (water && fleck < 6) {
            if (c === (hash >> 5 & 2) && a < 3) light = 19
            else if (c === 3) light = -8
          } else if (hot && fleck < 6) {
            if (a === (hash >> 6 & 2) || a === c) light = 25
          } else if (fleck < 2) {
            if (c === 0 && a < 3) light = 15
            else if (c === 2 && a > 0) light = -11
          }
          data[at] = r + light
          data[at + 1] = g + light
          data[at + 2] = b + light * (grass ? .45 : .8)
          data[at + 3] = 255
        }
      }
    }
  }
  ctx.putImageData(output, 0, 0)
  ctx.clip('evenodd')
  paintLayers(() => ctx, left, top, size, size, 1 / scale)
  ctx.restore()
  return canvas
}
