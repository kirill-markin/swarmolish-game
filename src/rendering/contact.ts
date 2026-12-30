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
function contactRadii(depth: number) {
  const diameter = 2 * depth - 1
  return Array.from({ length: depth }, (_, y) => Math.floor(Math.sqrt(diameter ** 2 - (2 * y) ** 2)))
}

export function contactBands(thickness: number) {
  // On a one-row footprint the two tones can only separate at the sides.
  if (thickness === 1) return { outer: [2], inner: [1] }
  return {
    outer: contactRadii(Math.ceil(thickness * .75)),
    inner: contactRadii(Math.ceil(thickness * .5)),
  }
}

// Wrap the rim in both directions. The upright art hides the far side except at exposed edges.
function contactFringe(mask: Uint8Array, width: number, x: number, y: number, radii: number[], strength: number) {
  const end = Math.min(mask.length / width, y + radii.length)
  for (let j = Math.max(0, y - radii.length); j < end; j++) {
    const r = radii[j < y ? y - j - 1 : j - y]
    const stop = j * width + Math.min(width, x + r + 1)
    for (let k = j * width + Math.max(0, x - r); k < stop; k++) mask[k] = Math.max(mask[k], strength)
  }
}

export function stampContact(mask: Uint8Array, width: number, x: number, y: number, bands: ReturnType<typeof contactBands>) {
  contactFringe(mask, width, x, y, bands.outer, 1)
  contactFringe(mask, width, x, y, bands.inner, 2)
}

export function contactRuns(rows: Int32Array, thickness: number, supports: (x: number, y: number) => boolean) {
  const runs: [x: number, y: number, width: number, strength: number][] = []
  const feet = rows.map((y, x) => y && supports(x, y) ? y : 0)
  const bands = contactBands(thickness)
  const { outer } = bands
  const pad = outer[0]
  // Clip each support before stamping so a shadow cannot jump a narrow gap
  // and reappear beside another support at a different height.
  let previous = 0
  for (let start = 0; start < feet.length;) {
    if (!feet[start]) {
      start++
      continue
    }
    let end = start, top = feet[start], bottom = top
    while (end < feet.length && feet[end]) {
      top = Math.min(top, feet[end])
      bottom = Math.max(bottom, feet[end++])
    }
    let next = end
    while (next < feet.length && !feet[next]) next++
    const left = start - (previous ? Math.min(pad, Math.floor((start - previous) / 3)) : pad)
    const right = end + (next < feet.length ? Math.min(pad, Math.floor((next - end) / 3)) : pad)
    const width = right - left
    top -= 2 * outer.length
    bottom += outer.length
    const mask = new Uint8Array(width * (bottom - top))
    for (let x = start; x < end; x++) stampContact(mask, width, x - left, feet[x] - top, bands)
    // Only the first few pixels of either receding edge can show past a corner.
    for (const side of [-1, 1]) {
      const corner = side === 1 ? start : end - 1
      for (let j = 1; j < outer.length && 2 * j < end - start; j++) {
        stampContact(mask, width, corner + side * 2 * j - left, feet[corner] - j - top, bands)
      }
    }
    // Protect the artwork on combined rubble frames.
    for (let y = top; y < bottom; y++) {
      const row = (y - top) * width
      for (let x = 0; x < width;) {
        const strength = mask[row + x]
        const from = x++
        if (!strength || y < (rows[left + from] ?? 0)) continue
        while (x < width && mask[row + x] === strength && y >= (rows[left + x] ?? 0)) x++
        runs.push([left + from, y, x - from, strength])
      }
    }
    previous = end
    start = next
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
