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

// A circle on the ground projects to a 2:1 ellipse. Sample at pixel centers.
export function contactRadii(depth: number) {
  const diameter = 2 * depth - 1
  return Array.from({ length: depth }, (_, y) => Math.floor(Math.sqrt(diameter ** 2 - (2 * y) ** 2)))
}

// Wrap the rim in both directions. The upright art hides the far side except at exposed edges.
export function contactFringe(mask: Uint8Array, width: number, x: number, y: number, radii: number[], strength: number) {
  const end = Math.min(mask.length / width, y + radii.length)
  for (let j = Math.max(0, y - radii.length); j < end; j++) {
    const r = radii[j < y ? y - j - 1 : j - y]
    const stop = j * width + Math.min(width, x + r + 1)
    for (let k = j * width + Math.max(0, x - r); k < stop; k++) mask[k] = Math.max(mask[k], strength)
  }
}

export function contactRuns(rows: Int32Array, thickness: number, supports: (x: number, y: number) => boolean) {
  const runs: [x: number, y: number, width: number, strength: number][] = []
  const feet = rows.map((y, x) => y && supports(x, y) ? y : 0)
  const outer = contactRadii(Math.ceil(thickness * .75))
  const inner = thickness === 1 ? [0] : contactRadii(Math.ceil(thickness * .5))
  const pad = outer[0]
  const width = rows.length + 2 * pad
  let top = Infinity, bottom = 0
  for (const y of feet) if (y) {
    top = Math.min(top, y - 2 * outer.length)
    bottom = Math.max(bottom, y + outer.length)
  }
  if (!bottom) return runs
  const mask = new Uint8Array(width * (bottom - top))
  function stamp(x: number, y: number) {
    contactFringe(mask, width, x + pad, y - top, outer, 1)
    contactFringe(mask, width, x + pad, y - top, inner, 2)
  }
  for (let x = 0; x < feet.length; x++) {
    if (!feet[x]) continue
    stamp(x, feet[x])
    // Only the first few pixels of either receding edge can show past a corner.
    for (const side of [-1, 1]) {
      if (feet[x - side]) continue
      for (let j = 1; j < outer.length; j++) {
        const next = x + side * 2 * j
        if (!feet[next - side] || !feet[next]) break
        stamp(next, feet[x] - j)
      }
    }
  }
  // Protect the artwork on combined rubble frames and leave space between separate supports.
  const floor = new Int32Array(width)
  floor.set(rows, pad)
  for (let x = 0; x < feet.length;) {
    if (feet[x]) {
      x++
      continue
    }
    const start = x
    while (x < feet.length && !feet[x]) x++
    if (start && x < feet.length) {
      const margin = Math.floor((x - start) / 3)
      floor.fill(bottom, start + pad + margin, x + pad - margin)
    }
  }
  for (let y = top; y < bottom; y++) {
    const row = (y - top) * width
    for (let x = 0; x < width;) {
      const strength = mask[row + x]
      const start = x++
      if (!strength || y < floor[start]) continue
      while (x < width && mask[row + x] === strength && y >= floor[x]) x++
      runs.push([start - pad, y, x - start, strength])
    }
  }
  return runs
}

export function contactStrip(ctx: OffscreenCanvasRenderingContext2D, rows: Int32Array,
  left: number, top: number, { thickness, ink }: Contact, supports: (x: number, y: number) => boolean) {
  ctx.save()
  ctx.resetTransform()
  const edge = ink.slice(0, 7) + '60'
  for (const [x, y, width, strength] of contactRuns(rows, thickness, supports)) {
    ctx.fillStyle = strength === 2 ? ink : edge
    ctx.clearRect(left + x, top + y, width, 1)
    ctx.fillRect(left + x, top + y, width, 1)
  }
  ctx.restore()
}

export function bottomRows(canvas: OffscreenCanvas) {
  const { width, height } = canvas
  return supportRows(canvas.getContext('2d')!.getImageData(0, 0, width, height), 0, 0, width, height)
}
