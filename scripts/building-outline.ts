import { pixels } from '../src/rendering/pixels.ts'

// Median distance from the Village house silhouette to its first lit pixel at 4×.
const reference = 5.8
const reach = 9

function neighborhood(width: number) {
  const steps: { x: number, offset: number, distance: number }[] = []
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      const distance = Math.hypot(x, y)
      if (distance <= reach) steps.push({ x, offset: y * width + x, distance })
    }
  }
  return steps.sort((a, b) => a.distance - b.distance)
}

export function normalizeOutline(tile: OffscreenCanvas): OffscreenCanvas {
  const { width, height } = tile
  const frame = tile.getContext('2d')!.getImageData(0, 0, width, height)
  const { data } = frame
  const mask = new Uint8Array(width * height)
  const ink = 1, lit = 2
  for (let i = 0; i < mask.length; i++) {
    const p = i * 4
    if (data[p + 3] < 128) continue
    const brightness = data[p] * .3 + data[p + 1] * .55 + data[p + 2] * .15
    mask[i] = brightness > 62 ? lit : ink
  }

  // Measure the whole frame so dark windows and shaded walls don't dent the contour.
  const steps = neighborhood(width)
  const edge: number[] = []
  const thickness: number[] = []
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || (mask[i - 1] && mask[i + 1] && mask[i - width] && mask[i + width])) continue
    const x = i % width
    const nearest = steps.find(step => mask[i + step.offset] === lit && x + step.x >= 0 && x + step.x < width)
    edge.push(i)
    thickness.push(nearest?.distance ?? reach)
  }
  if (!edge.length) throw new RangeError('Empty building silhouette')
  thickness.sort((a, b) => a - b)
  const change = Math.round(reference - thickness[Math.floor(edge.length / 2)])
  if (!change) return tile

  const rgba = new Uint32Array(data.buffer)
  // When trimming, the edge itself is the first pixel removed.
  const radius = change > 0 ? change : -change - 1
  const disk = steps.filter(step => step.distance <= radius)
  for (const i of edge) {
    const x = i % width, y = Math.floor(i / width)
    if (x <= radius || y <= radius || x >= width - 1 - radius || y >= height - 1 - radius) {
      throw new RangeError('Building outline exceeds frame')
    }
    // Trim the entire rim, including lighter flecks that would otherwise float free.
    if (change > 0 && mask[i] !== ink) continue
    for (const { offset } of disk) {
      const j = i + offset
      if (change < 0) rgba[j] = 0
      else if (!mask[j]) rgba[j] = rgba[i]
    }
  }
  const result = pixels(width, height)
  result.ctx.putImageData(frame, 0, 0)
  return result.canvas
}
