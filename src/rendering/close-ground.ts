import { mix } from '../generation/campaign-base.ts'
import { worldTileApron } from './atlas-tiles.ts'
import { pixels } from './pixels.ts'

// A cell owns its marks at both resolutions, including the apron of the next tile.
// Sample a quarter-pixel grid even at 2x so stems, chips and ripples stay put.
export function closeGround(source: OffscreenCanvas, left: number, top: number, scale: number) {
  const size = (source.width - 2 * worldTileApron) * scale + 2 * worldTileApron
  const pad = worldTileApron / scale
  const start = worldTileApron - pad
  const input = source.getContext('2d')!.getImageData(start, start, size / scale, size / scale)
  const { canvas, ctx } = pixels(size, size)
  const output = ctx.createImageData(size, size)
  const data = output.data
  for (let j = 0; j < input.height; j++) {
    for (let i = 0; i < input.width; i++) {
      const k = 4 * (j * input.width + i)
      const r = input.data[k], g = input.data[k + 1], b = input.data[k + 2]
      const x = left - pad + i, y = top - pad + j
      const hash = mix(Math.imul(x, 73856093) ^ Math.imul(y, 19349663))
      const grass = g > r && g > b
      const water = b > r + 18 && b > g
      const hot = r > g * 1.8 && r > 110
      const fleck = hash & 31
      for (let v = 0; v < scale; v++) {
        for (let u = 0; u < scale; u++) {
          const a = u * 4 / scale, c = v * 4 / scale
          const at = ((j * scale + v) * size + i * scale + u) * 4
          let light = 0
          if (grass && fleck < 5) {
            // Paired blades, with a warm tip and a shadow at the root.
            const stem = hash & 32 ? 2 : 1
            if (a === stem || a === 2 && c >= 2 || a === 0 && c === 1) light = c < 2 ? 17 : -16
            else if (c === 3 && a > 1) light = -9
          } else if (water && fleck < 8) {
            if (c === (hash >> 5 & 2) && a < 3) light = 19
            else if (c === 3) light = -8
          } else if (hot && fleck < 9) {
            if (a === (hash >> 6 & 2) || a === c) light = 25
          } else if (fleck < 4) {
            if (c === 0 && a < 3) light = 15
            else if (c === 2 && a > 0) light = -17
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
  return canvas
}
