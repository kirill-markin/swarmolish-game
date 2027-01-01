import { pixels } from '../src/rendering/pixels.ts'

// Trace the upper wings behind the pauldrons on the same 800-unit grid in
// both straight views. A hard cut preserves the indexed colors at the seam.
export function judgeWings(ctx: OffscreenCanvasRenderingContext2D, image: OffscreenCanvas, column: number, base: number, frame: number) {
  const size = image.height
  const body = image.getContext('2d')!.getImageData(column * size, 0, size, size)
  const layer = pixels(size, size)
  const wing = layer.ctx.createImageData(size, size)
  const torso = new Uint32Array(body.data.buffer)
  const feathers = new Uint32Array(wing.data.buffer)
  const scale = size / 800
  const spread = frame === 3
  ctx.translate(-size / 2, -base - Math.round(size * (spread ? .018 : .009)))
  for (const side of [-1, 1]) {
    feathers.fill(0)
    for (let x = Math.round(120 * scale); x < Math.round(339 * scale); x++) {
      const u = x / scale
      const bottom = Math.round(scale * Math.min(326, Math.max(306 - (u - 308) * 1.7, 294 - (u - 322) * .55)))
      for (let y = Math.round(110 * scale); y < bottom; y++) {
        const i = y * size + (side < 0 ? x : size - 1 - x)
        feathers[i] = torso[i]
        torso[i] = 0
      }
    }
    layer.ctx.putImageData(wing, 0, 0)
    ctx.save()
    ctx.translate((400 + side * 67) * scale, 331 * scale)
    ctx.rotate(side * (spread ? .83 : .5))
    ctx.translate(-(400 + side * 85) * scale, -314 * scale)
    ctx.drawImage(layer.canvas, 0, 0)
    ctx.restore()
  }
  layer.ctx.putImageData(body, 0, 0)
  ctx.drawImage(layer.canvas, 0, 0)
}
