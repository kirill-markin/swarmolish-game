export type Curve = readonly (readonly [number, number])[]

export function interpolate(points: Curve, x: number): number {
  if (x <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [end, b] = points[i]
    if (x <= end) {
      const [start, a] = points[i - 1]
      return a + (b - a) * (x - start) / (end - start)
    }
  }
  return points.at(-1)![1]
}
