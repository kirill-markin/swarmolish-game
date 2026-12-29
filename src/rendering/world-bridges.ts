import type { RoadPiece } from '../generation/world-network.ts'
import { projection, type Point } from '../world.ts'

export function bridgeRuns(pieces: readonly RoadPiece[]) {
  const spans: Point[][] = []
  let span: Point[] | undefined
  for (const { a, b, bridge } of pieces) {
    if (!bridge) {
      span = undefined
      continue
    }
    const tail = span?.at(-1)
    if (!span || tail?.x !== a.x || tail.y !== a.y) {
      span = [a]
      spans.push(span)
    }
    span.push(b)
  }
  return spans
}

export function paintWorldBridges(groundLayer: () => OffscreenCanvasRenderingContext2D, spans: readonly Point[][],
  left: number, top: number, width: number, height: number, step: number,
  surface?: OffscreenCanvasRenderingContext2D) {
  if (step > 16) return
  const project = ({ x, y }: Point) => ({ x: (x - left) / step, y: (y * projection - top) / step })
  function draw(ctx: OffscreenCanvasRenderingContext2D, points: readonly Point[], color: string, thickness: number) {
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (const point of points.slice(1)) ctx.lineTo(point.x, point.y)
    ctx.lineJoin = 'round'
    ctx.strokeStyle = color
    ctx.lineWidth = thickness / step
    ctx.stroke()
  }
  function stroke(points: readonly Point[], color: string, thickness: number) {
    draw(groundLayer(), points, color, thickness)
    if (surface) draw(surface, points, color, thickness)
  }
  for (const span of spans) {
    const points = span.map(project)
    const first = points[0], last = points.at(-1)!
    const margin = 30 / step
    if (points.every(point => point.x < -margin) || points.every(point => point.x > width + margin)
      || points.every(point => point.y < -margin) || points.every(point => point.y > height + margin)) continue
    const deck = points.map(point => {
      const rise = Math.min(10 / step, Math.hypot(point.x - first.x, point.y - first.y) * .61,
        Math.hypot(point.x - last.x, point.y - last.y) * .61)
      return { x: point.x, y: point.y - rise }
    })
    draw(groundLayer(), points.map(({ x, y }) => ({ x: x + 3 / step, y: y + 5 / step })), '#33243380', 43)
    stroke(deck.map(({ x, y }) => ({ x, y: y + 4 / step })), '#653d38', 39)
    stroke(deck, '#d7a260', 36)
    const leftRail: Point[] = [], rightRail: Point[] = []
    let along = 0
    for (let i = 1; i < deck.length; i++) {
      const a = deck[i - 1], b = deck[i]
      const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy)
      if (length === 0) continue
      const u = -dy / length * 16 / step, v = dx / length * 16 / step
      leftRail.push({ x: a.x + u, y: a.y + v - 4 / step })
      rightRail.push({ x: a.x - u, y: a.y - v - 4 / step })
      if (i === deck.length - 1) {
        leftRail.push({ x: b.x + u, y: b.y + v - 4 / step })
        rightRail.push({ x: b.x - u, y: b.y - v - 4 / step })
      }
      for (; along < length; along += 8 / step) {
        const x = a.x + dx * along / length, y = a.y + dy * along / length
        stroke([{ x: x + u, y: y + v }, { x: x - u, y: y - v }], '#805139', 1.7)
      }
      along -= length
    }
    for (const rail of [leftRail, rightRail]) {
      if (rail.length < 2) continue
      stroke(rail, '#694136', 5)
      stroke(rail.map(({ x, y }) => ({ x, y: y - 1.5 / step })), '#edbe78', 1.7)
    }
  }
}
