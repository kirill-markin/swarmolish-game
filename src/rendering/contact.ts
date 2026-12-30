import { shadowInk } from './lighting.ts'

export const contactInk = shadowInk + '85'
export const ashContactInk = '#21172e9c'
export type Contact = { thickness: number, ink: string }

// First empty row below each solid column. Zero denotes a gap in the sprite.
export function supportRows(image: ImageData, left: number, top: number, width: number, height: number) {
  const rows = new Int32Array(width)
  for (let x = 0; x < width; x++) {
    for (let y = height - 1; y >= 0; y--) {
      if (image.data[((top + y) * image.width + left + x) * 4 + 3] < 128) continue
      rows[x] = y + 1
      break
    }
  }
  return rows
}

export function contactStrip(ctx: OffscreenCanvasRenderingContext2D, rows: Int32Array,
  left: number, top: number, { thickness, ink }: Contact, supports: (x: number, y: number) => boolean) {
  ctx.save()
  ctx.resetTransform()
  ctx.fillStyle = ink
  // Replace the cast tone so overlapping contact pixels never compound.
  for (let x = 0; x < rows.length; x++) {
    const y = rows[x]
    if (!y || !supports(x, y)) continue
    ctx.clearRect(left + x, top + y, 1, thickness)
    ctx.fillRect(left + x, top + y, 1, thickness)
  }
  ctx.restore()
}

export function bottomRows(canvas: OffscreenCanvas) {
  const { width, height } = canvas
  return supportRows(canvas.getContext('2d')!.getImageData(0, 0, width, height), 0, 0, width, height)
}
