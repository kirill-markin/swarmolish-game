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

// Signed distances along the normals of two parallel, convex banks.
function banks({ outer, inner }: MoatBelt) {
  return outer.map((p, i) => {
    const next = outer[(i + 1) % outer.length]
    const dx = next.x - p.x, dy = next.y - p.y
    const width = Math.hypot(dx, dy) * Math.sign(dx * (inner[i].y - p.y) - dy * (inner[i].x - p.x))
    const x = -dy / width, y = dx / width
    return { x, y, far: x * p.x + y * p.y, near: x * inner[i].x + y * inner[i].y }
  })
}

export function beltInView(belt: MoatBelt, left: number, top: number, width: number, height: number) {
  const x = left + width / 2, y = (top + height / 2) / projection
  let inside = true
  for (const edge of banks(belt)) {
    const along = x * edge.x + y * edge.y
    const reach = Math.abs(edge.x) * (width / 2 + 6) + Math.abs(edge.y) * (height / 2 + 12) / projection
    if (along + reach < edge.far) return false
    if (along - reach < edge.near) inside = false
  }
  return !inside
}

// Soften the bevel joins by at most one ground pixel.
function roundedLip(a: number, b: number) {
  const blend = Math.max(0, 4 - Math.abs(a - b))
  return Math.min(a, b) - blend * blend / 16
}

export function paintBelt(image: ImageData, belt: MoatBelt, cx: number, cy: number, scale: number,
  noise: Grain, liquid: typeof waterColor) {
  const edges = banks(belt)
  const { width, height } = image
  const column = (x: number) => Math.min(width, Math.max(0, Math.ceil((cx + x) * scale)))
  for (let j = 0; j < height; j++) {
    const py = j / scale - cy, y = py / projection
    // Clip each scanline to the two strips of water and their stone lips.
    let start = 0, end = width, skip = 0, resume = width
    for (const edge of edges) {
      const dy = edge.y * y
      if (edge.x === 0) {
        if (dy < edge.far - 3) end = 0
        if (dy < edge.near + 3) resume = 0
      } else if (edge.x > 0) {
        start = Math.max(start, column((edge.far - dy - 3) / edge.x))
        skip = Math.max(skip, column((edge.near - dy + 3) / edge.x))
      } else {
        end = Math.min(end, column((edge.far - dy - 3) / edge.x))
        resume = Math.min(resume, column((edge.near - dy + 3) / edge.x))
      }
    }
    for (let i = start; i < end; i++) {
      if (i >= skip && i < resume) i = resume
      if (i >= end) break
      const x = i / scale - cx
      let outer = Infinity, inner = Infinity
      for (const edge of edges) {
        const d = edge.x * x + edge.y * y
        outer = roundedLip(outer, d - edge.far)
        inner = roundedLip(inner, d - edge.near)
      }
      const depth = Math.min(outer, -inner)
      if (depth < 0) {
        const seam = (x + .5 * y) / 7
        paint(image, i, j, depth > -.65 || seam - Math.floor(seam) < .08 ? 0x5c4640 : depth < -2.35 ? 0xebbc7c :
          noise(x / 4, py) > .15 ? 0xa9754d : 0xc58b59)
      } else {
        paint(image, i, j, liquid(x, py, depth * 1.4, 1, noise))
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
