import type { MoatBelt } from '../city-moat.ts'
import { worldPoint, type Moat } from '../fort.ts'
import { projection, type Point } from '../world.ts'
import { moatTimbers, shadeMoat } from './bridge-art.ts'
import { paint, type Grain } from './contour.ts'
import { waterColor } from './relief.ts'

export function bridgePosts({ deck, geometry, center, belt }: Moat) {
  const posts = belt ? belt.bridges.flat() : []
  for (const x of [deck.left, deck.right]) for (const y of [deck.top, deck.bottom]) {
    posts.push(worldPoint(center, x, y, geometry))
  }
  return posts
}

export function beltInView(belt: MoatBelt, left: number, top: number, width: number, height: number) {
  const x = left + width / 2, y = (top + height / 2) / projection
  const dx = width / 2 + 6, dy = (height / 2 + 12) / projection
  return belt.banks.some(bank => bank.left <= x + dx && bank.right >= x - dx &&
    bank.top <= y + dy && bank.bottom >= y - dy && bank.edges.every(edge =>
      edge.x * x + edge.y * y <= edge.limit + Math.abs(edge.x) * dx + Math.abs(edge.y) * dy))
}

export function paintBelt(image: ImageData, belt: MoatBelt, cx: number, cy: number, scale: number,
  noise: Grain, liquid: typeof waterColor) {
  // A scanline can meet the channel many times around recesses. Clip each
  // strip independently, extending the stone lips but not the corner seams.
  for (const bank of belt.banks) {
    const { edges } = bank
    const [, far, , near] = edges
    const top = Math.max(0, Math.floor((cy + bank.top * projection - 3) * scale))
    const bottom = Math.min(image.height, Math.ceil((cy + bank.bottom * projection + 3) * scale))
    for (let j = top; j < bottom; j++) {
      const py = j / scale - cy, y = py / projection
      let start = 0, end = image.width
      for (const edge of edges) {
        const room = edge.limit - edge.y * y + (edge === far || edge === near ? 3 : 1e-7)
        if (edge.x === 0) {
          if (room < 0) end = 0
        } else {
          const column = (room / edge.x + cx) * scale
          if (edge.x > 0) end = Math.min(end, Math.floor(column) + 1)
          else start = Math.max(start, Math.ceil(column))
        }
      }
      for (let i = start; i < end; i++) {
        const x = i / scale - cx
        const depth = Math.min(far.limit - far.x * x - far.y * y, near.limit - near.x * x - near.y * y)
        if (depth < 0) {
          const seam = (x + .5 * y) / 7
          paint(image, i, j, depth > -.65 || seam - Math.floor(seam) < .08 ? 0x5c4640 : depth < -2.35 ? 0xebbc7c :
            noise(x / 4, py) > .15 ? 0xa9754d : 0xc58b59)
        } else {
          paint(image, i, j, liquid(x, py, depth * 1.4, 1, noise))
        }
      }
    }
  }
  for (const bridge of belt.bridges) paintBridge(image, bridge, cx, cy, scale)
}

function paintBridge(image: ImageData, corners: readonly Point[], cx: number, cy: number, scale: number) {
  const [a, b, , d] = corners
  const width = Math.hypot(b.x - a.x, b.y - a.y), length = Math.hypot(d.x - a.x, d.y - a.y)
  const timber = moatTimbers(width)
  const xs = corners.map(p => (cx + p.x) * scale), ys = corners.map(p => (cy + p.y * projection) * scale)
  const left = Math.max(0, Math.floor(Math.min(...xs) - 6 * scale))
  const top = Math.max(0, Math.floor(Math.min(...ys) - 6 * scale))
  const right = Math.min(image.width, Math.ceil(Math.max(...xs) + 6 * scale))
  const bottom = Math.min(image.height, Math.ceil(Math.max(...ys) + 6 * scale))
  for (let j = top; j < bottom; j++) for (let i = left; i < right; i++) {
    const x = i / scale - cx - a.x, y = (j / scale - cy) / projection - a.y
    const u = (x * (b.x - a.x) + y * (b.y - a.y)) / width
    const v = (x * (d.x - a.x) + y * (d.y - a.y)) / length
    const edge = Math.min(u, width - u), end = Math.min(v, length - v)
    if (edge >= -1 && end >= -3) paint(image, i, j, timber(u, v))
    else if (edge > (u < 0 ? -3 : -6) && end >= 0) shadeMoat(image, i, j, edge)
  }
}
