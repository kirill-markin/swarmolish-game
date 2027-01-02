import type { Footprint } from '../generation/impact-terrain.ts'
import { ambientPatches, type Accent, type Channel, type Tuft } from './ambient-patches.ts'
import type { paintInspection } from './inspection.ts'
import type { Tree } from './world-understory.ts'
import { mix } from '../generation/campaign-base.ts'
import { worldTileApron } from './atlas-tiles.ts'
import { pixels } from './pixels.ts'
import { surface, type surfaceGrid, type surfacePainter } from './surface.ts'

// Sample sparse world anchors, then discard highlights covered by bridges,
// canopies or rocks. The core owns each point even where tile aprons overlap.
function highlights(ctx: OffscreenCanvasRenderingContext2D, output: ImageData, left: number, top: number,
  scale: number, kinds: Uint8Array, stride: number) {
  const size = output.width, pad = worldTileApron
  const side = (size - 2 * pad) / scale
  const candidates = []
  const west = left + pad / scale, north = top + pad / scale
  for (let j = Math.floor(north / 18); j * 18 < north + side; j++) {
    for (let i = Math.floor(west / 32); i * 32 < west + side; i++) {
      const hash = mix(Math.imul(i, 73856093) ^ Math.imul(j, 19349663))
      const a = i * 32 + (hash & 31) - west, b = j * 18 + (hash >>> 8) % 18 - north
      if (a < 0 || a >= side || b < 0 || b >= side) continue
      const y = pad + b * scale
      let brightest = 0
      let point: { x: number, y: number, color: string, at: number, hash: number } | undefined
      // Place each pulse on a nearby crest or ember without lighting dry land.
      for (let t = Math.max(a - 4, 0); t < Math.min(a + 5, side); t++) {
        const material = kinds[(b + pad) * stride + t + pad]
        const water = material === surface.water
        if (!water && material !== surface.lava && material !== surface.ash) continue
        const x = pad + t * scale
        const at = (y * size + x) * 4
        const red = output.data[at], blue = output.data[at + 2]
        if (water ? red > blue + 28 : red < 215 || blue > 80) continue
        const strength = output.data[at + 1] + (water ? blue : red)
        if (strength <= brightest) continue
        brightest = strength
        const color = water ? (blue < 110 ? '#7297b5' : '#e5fff4') : '#fff49b'
        point = { x, y, color, at, hash }
      }
      if (point) candidates.push(point)
    }
  }
  if (!candidates.length) return
  const image = ctx.getImageData(0, 0, size, size).data
  const result: Accent[] = []
  for (const { x, y, color, at, hash } of candidates.sort((a, b) => a.hash - b.hash)) {
    let clear = true
    for (let i = at; i < at + 8; i++) if (image[i] !== output.data[i]) clear = false
    if (clear) result.push({ kind: 'glint', x, y, color, hash })
    if (result.length === 5) break
  }
  return result
}

export function closeGround(source: ImageData, left: number, top: number, scale: number,
  depth: Float32Array, refine: Uint8Array, roadAt: (x: number, py: number, k: number) => number | undefined,
  sculpt: (target: ImageData, left: number, top: number, step: number) => void,
  paintLayers: (layer: () => OffscreenCanvasRenderingContext2D, left: number, top: number,
    width: number, height: number, step: number) => void, shade: ReturnType<typeof surfacePainter>, grid?: ReturnType<typeof surfaceGrid>) {
  const size = (source.width - 2 * worldTileApron) * scale + 2 * worldTileApron
  const start = worldTileApron - worldTileApron / scale
  left += start
  top += start
  const { canvas, ctx } = pixels(size, size)
  const output = ctx.createImageData(size, size)
  const data = output.data, input = source.data
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, size, size)
  for (let j = 0; j < size / scale; j++) {
    const row = (j + start) * source.width + start
    let run = -1
    for (let i = 0; i < size / scale; i++) {
      const k = row + i
      const obstacle = depth[k] !== -Infinity
      if (obstacle && run < 0) run = i
      if (obstacle && (depth[k + 1] === -Infinity || i + 1 === size / scale)) {
        ctx.rect(run * scale, j * scale, (i + 1 - run) * scale, scale)
        run = -1
      }
      for (let v = 0; v < scale; v++) {
        const y = top + j + v / scale
        for (let u = 0; u < scale; u++) {
          const x = left + i + u / scale
          const at = ((j * scale + v) * size + i * scale + u) * 4
          const color = obstacle ? input[k * 4] << 16 | input[k * 4 + 1] << 8 | input[k * 4 + 2]
            : (refine[k] ? roadAt(x, y, k) : undefined) ?? shade(k, x, y, u / scale, v / scale)
          data[at] = color >> 16
          data[at + 1] = color >> 8 & 255
          data[at + 2] = color & 255
          data[at + 3] = 255
        }
      }
    }
  }
  sculpt(output, left, top, 1 / scale)
  ctx.putImageData(output, 0, 0)
  ctx.clip('evenodd')
  paintLayers(() => ctx, left, top, size, size, 1 / scale)
  ctx.restore()
  function accents(trees: Tree[], tufts: Tuft[], scenery: ReturnType<typeof paintInspection>, channels: Channel[], areas: readonly Footprint[]) {
    if (!grid) return
    if (scale !== 4) return highlights(ctx, output, left, top, scale, grid.kind, source.width)
    return ambientPatches(ctx.getImageData(0, 0, size, size), left, top, areas, {
      ground: new Uint32Array(output.data.buffer), grid, road: refine, stride: source.width, trees, tufts, scenery, channels,
    })
  }
  return { canvas, accents }
}
