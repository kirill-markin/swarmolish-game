import { pixels } from './pixels.ts'
import { bridgeArt } from './bridge-art.ts'
import { shadowInk } from './lighting.ts'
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
    if (a.x === b.x && a.y === b.y) continue
    const tail = span?.at(-1)
    if (!span || tail?.x !== a.x || tail.y !== a.y) {
      span = [a]
      spans.push(span)
    }
    span.push(b)
  }
  return spans
}

type Rib = { x: number, y: number, u: number, v: number, lift: number }

// Sample equal runs on the ground before foreshortening. Keep both banks level
// and rotate the cross beams gradually through bends in the road.
function crossSections(span: readonly Point[]) {
  const lengths = [0]
  for (let i = 1; i < span.length; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(span[i].x - span[i - 1].x, span[i].y - span[i - 1].y))
  }
  const total = lengths.at(-1)!
  const count = Math.max(1, Math.round(total / 6))
  const ribs: Rib[] = []
  for (let i = 0, j = 1; i <= count; i++) {
    const d = total * i / count
    while (j < span.length - 1 && lengths[j] < d) j++
    const a = span[j - 1], b = span[j]
    const t = (d - lengths[j - 1]) / (lengths[j] - lengths[j - 1])
    const lift = Math.min(8, total * .07) * 4 * (i / count) * (1 - i / count)
    ribs.push({ x: a.x + (b.x - a.x) * t, y: (a.y + (b.y - a.y) * t) * projection, u: 0, v: 0, lift })
  }
  for (const [i, rib] of ribs.entries()) {
    const a = ribs[Math.max(0, i - 2)], b = ribs[Math.min(count, i + 2)]
    const dx = b.x - a.x, dy = (b.y - a.y) / projection
    const length = Math.hypot(dx, dy)
    rib.u = -dy / length
    rib.v = dx / length * projection
  }
  return ribs
}

function paintSpan(ctx: OffscreenCanvasRenderingContext2D, ribs: Rib[], step: number) {
  const last = ribs.length - 1
  const bays = Math.max(1, Math.round(last / 4))
  const posts = Array.from({ length: bays + 1 }, (_, i) => ribs[Math.round(i * last / bays)])
  const sides = [-1, 1]
  function ribbon(radius: number, depth: number, color: string) {
    ctx.beginPath()
    for (const side of sides) for (let i = 0; i <= last; i++) {
      const { x, y, u, v, lift } = ribs[side < 0 ? i : last - i]
      ctx.lineTo(x + u * radius * side, y + v * radius * side - lift + depth)
    }
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }
  // Project the raised span onto the water. Landings have almost no offset.
  ctx.fillStyle = shadowInk + '5c'
  ctx.beginPath()
  for (const side of sides) for (let i = 0; i <= last; i++) {
    const { x, y, u, v, lift } = ribs[side < 0 ? i : last - i]
    ctx.lineTo(x + u * 19 * side + lift * .5, y + v * 19 * side + 3 + lift * .3)
  }
  ctx.closePath()
  // Join the short, rounded post projections to the span in one mask.
  for (const side of sides) for (const { x, y, u, v, lift } of posts) {
    const px = x + u * 18 * side, py = y + v * 18 * side + 2
    const reach = 4 + lift * .4
    ctx.moveTo(px + 2, py - 2)
    ctx.lineTo(px + reach + 3, py - 1 + reach * projection)
    ctx.quadraticCurveTo(px + reach + 6, py + 2 + reach * projection, px + reach - 2, py + 1 + reach * projection)
    ctx.lineTo(px - 2, py + 1)
    ctx.closePath()
  }
  ctx.fill()
  if (step > 2) {
    ribbon(20, 3, '#613338')
    ribbon(18, 0, '#c78346')
    return
  }
  const { boards, post, pier } = bridgeArt()
  for (const side of sides) for (const { x, y, u, v, lift } of posts) {
    const px = x + u * 18 * side, py = y + v * 18 * side
    const cut = Math.floor((8 - lift) * 4)
    ctx.drawImage(pier, 0, cut, 32, 52 - cut, px - 4, py - lift, 8, 13 - cut / 4)
  }
  ribbon(19, 3, '#512a32')
  ribbon(19, 1.5, '#87412c')
  ribbon(19, 0, '#5c3030')
  for (let i = 0; i < last; i++) {
    const a = ribs[i], b = ribs[i + 1]
    ctx.save()
    ctx.transform(b.x - a.x, b.y - a.y + a.lift - b.lift, (a.u + b.u) / 2, (a.v + b.v) / 2, a.x, a.y - a.lift)
    ctx.drawImage(boards, i % 8 * 24, 0, 24, 152, 0, -19, 1.04, 38)
    ctx.restore()
  }
  ctx.beginPath()
  for (const side of sides) {
    for (const [i, { x, y, u, v, lift }] of ribs.entries()) {
      if (i) ctx.lineTo(x + u * 16 * side, y + v * 16 * side - lift)
      else ctx.moveTo(x + u * 16 * side, y + v * 16 * side - lift)
    }
  }
  ctx.lineJoin = 'round'
  ctx.lineWidth = 2.6
  ctx.strokeStyle = '#582c32'
  ctx.stroke()
  ctx.lineWidth = 1
  ctx.strokeStyle = '#ffbd64'
  ctx.stroke()
  ctx.beginPath()
  for (const side of sides) {
    let previous: Point | undefined
    for (const { x, y, u, v, lift } of posts) {
      const px = x + u * 18 * side, py = y + v * 18 * side - lift - 7
      if (previous) ctx.quadraticCurveTo((previous.x + px) / 2, (previous.y + py) / 2 + 5, px, py)
      else ctx.moveTo(px, py)
      previous = { x: px, y: py }
    }
  }
  ctx.lineWidth = 2.2
  ctx.strokeStyle = '#452534'
  ctx.stroke()
  ctx.lineWidth = .9
  ctx.strokeStyle = '#fabc66'
  ctx.stroke()
  for (const side of sides) for (const { x, y, u, v, lift } of posts) {
    ctx.drawImage(post, x + u * 18 * side - 3.5, y + v * 18 * side - lift - 11, 7, 13)
  }
}

// A crossing can span many tiles. Keep the stamps local to this worker and
// bound their combined RGBA storage to 4 MiB, including inspection zoom.
const stamps = new Map<string, { canvas: OffscreenCanvas, x: number, y: number }>()
const maxPixels = 1024 * 1024
let area = 0

function bridgeStamp(key: string, span: readonly Point[], step: number, x: number, y: number, w: number, h: number) {
  const cached = stamps.get(key)
  if (cached) return cached
  const ribs = crossSections(span)
  const { ctx, canvas } = pixels(w, h)
  ctx.setTransform(1 / step, 0, 0, 1 / step, -x, -y)
  paintSpan(ctx, ribs, step)
  const stamp = { canvas, x, y }
  stamps.set(key, stamp)
  area += w * h
  while (area > maxPixels) {
    const [old, entry] = stamps.entries().next().value!
    area -= entry.canvas.width * entry.canvas.height
    stamps.delete(old)
  }
  return stamp
}

export function paintWorldBridges(groundLayer: () => OffscreenCanvasRenderingContext2D, spans: readonly Point[][],
  left: number, top: number, width: number, height: number, step: number) {
  if (step > 16) return
  for (const span of spans) {
    if (span.every(p => p.x < left - 32) || span.every(p => p.x > left + width * step + 32)
      || span.every(p => p.y * projection < top - 32) || span.every(p => p.y * projection > top + height * step + 32)) continue
    const key = step + ':' + span.map(p => p.x + ',' + p.y).join(';')
    const ctx = groundLayer()
    const draw = (stamp: ReturnType<typeof bridgeStamp>) =>
      ctx.drawImage(stamp.canvas, stamp.x - left / step, stamp.y - top / step)
    const cached = stamps.get(key)
    if (cached) {
      draw(cached)
      continue
    }
    const xs = span.map(p => p.x), ys = span.map(p => p.y * projection)
    const x = Math.floor((Math.min(...xs) - 32) / step), y = Math.floor((Math.min(...ys) - 32) / step)
    const right = Math.ceil((Math.max(...xs) + 32) / step), bottom = Math.ceil((Math.max(...ys) + 20) / step)
    if ((right - x) * (bottom - y) <= maxPixels) {
      draw(bridgeStamp(key, span, step, x, y, right - x, bottom - y))
      continue
    }
    // Keep huge crossings on a fixed grid. Clipping directly against each
    // requested crop would change antialiasing at its edges.
    const size = 512
    const startX = Math.max(0, Math.floor((left / step - x) / size))
    const startY = Math.max(0, Math.floor((top / step - y) / size))
    for (let j = y + startY * size; j < Math.min(bottom, top / step + height); j += size) {
      for (let i = x + startX * size; i < Math.min(right, left / step + width); i += size) {
        draw(bridgeStamp(key + '/' + i + '/' + j, span, step, i, j, Math.min(size, right - i), Math.min(size, bottom - j)))
      }
    }
  }
}
