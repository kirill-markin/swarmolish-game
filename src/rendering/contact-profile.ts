export const profileColumns = 16

// Horizontal positions are in world pixels, heights in quarter pixels.
export function contactOffset(points: readonly number[], x: number) {
  let i = 2
  while (i < points.length - 2 && points[i] < x) i += 2
  const t = Math.max(0, Math.min(1, (x - points[i - 2]) / (points[i] - points[i - 2])))
  return (points[i - 1] + t * (points[i + 1] - points[i - 1])) / 4
}
