import { profileColumns } from '../src/rendering/contact-profile.ts'

// Extend the outer supports under the eaves and bridge gaps between posts.
// Fit the largest remaining error first, bounding the GPU strip for every frame.
export function contactProfile(samples: readonly number[]) {
  const first = samples.findIndex(Number.isFinite)
  if (first < 0) throw new RangeError('Sprite has no ground support')
  const width = samples.length
  const heights = new Int16Array(width + 1)
  let a = first, b = first
  for (let x = 0; x <= width; x++) {
    if (x > b) {
      a = b
      while (++b < width && !Number.isFinite(samples[b])) continue
    }
    const y = b >= width || a === b ? samples[a] :
      samples[a] + (samples[b] - samples[a]) * (x - .5 - a) / (b - a)
    heights[x] = Math.round(4 * y)
  }
  const points = [0, width]
  while (points.length < profileColumns) {
    let worst = 2, at = 0, cut = 0
    for (let i = 1; i < points.length; i++) {
      const l = points[i - 1], r = points[i]
      const slope = (heights[r] - heights[l]) / (r - l)
      for (let x = l + 1; x < r; x++) {
        const error = Math.abs(heights[x] - heights[l] - (x - l) * slope)
        if (error > worst) {
          worst = error
          at = i
          cut = x
        }
      }
    }
    if (!at) break
    points.splice(at, 0, cut)
  }
  return points.flatMap(x => [x, heights[x]])
}
