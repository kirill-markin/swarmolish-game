import { ink, type Brush } from './masonry.ts'
import { pixels } from './pixels.ts'

const site = { width: 144, height: 152, x: 72, y: 115 }
type Vector = readonly [number, number]
// Colors a pixel by its position along a face. Undefined leaves a hole.
export type Material = (a: number, b: number) => string | undefined

function siteTile(): Brush {
  const tile = pixels(site.width, site.height)
  tile.ctx.translate(site.x, site.y)
  return tile
}

function noise(a: number, b: number): number {
  let n = Math.imul(a + 71, 374761393) ^ Math.imul(b + 173, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32
}

// Map every screen pixel back to the face, so slanted edges leave no gaps.
export function face({ box }: Brush, x: number, y: number, u: Vector, v: Vector, material: Material) {
  const across = Math.max(Math.abs(u[0]), Math.abs(u[1])), down = Math.max(Math.abs(v[0]), Math.abs(v[1]))
  const area = u[0] * v[1] - u[1] * v[0]
  const xs = [x, x + u[0], x + v[0], x + u[0] + v[0]], ys = [y, y + u[1], y + v[1], y + u[1] + v[1]]
  for (let py = Math.floor(Math.min(...ys)); py <= Math.max(...ys); py++) {
    for (let px = Math.floor(Math.min(...xs)); px <= Math.max(...xs); px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y
      const a = (dx * v[1] - dy * v[0]) / area, b = (dy * u[0] - dx * u[1]) / area
      if (a < 0 || a >= 1 || b < 0 || b >= 1) continue
      const color = material(Math.floor(a * across), Math.floor(b * down))
      if (color) box(px, py, 1, 1, color)
    }
  }
}

// Paint a part on its own and trim its silhouette in ink, keeping overlapping parts readable.
export function outlined(brush: Brush, paint: (part: Brush) => void) {
  const part = siteTile()
  paint(part)
  const edge = pixels(site.width, site.height)
  edge.ctx.drawImage(part.canvas, 0, 0)
  edge.ctx.globalCompositeOperation = 'source-in'
  edge.box(0, 0, site.width, site.height, ink)
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) brush.ctx.drawImage(edge.canvas, dx - site.x, dy - site.y)
  brush.ctx.drawImage(part.canvas, -site.x, -site.y)
}

const stones = {
  lit: ['#ffdfa6', '#efd09c', '#dcb58c', '#e6c494', '#b48467'],
  shaded: ['#a08180', '#ae8b83', '#907688', '#9a7f84', '#66516a'],
}
type Side = keyof typeof stones

export function masonry(side: Side): Material {
  const tones = stones[side]
  return (a, b) => {
    const row = Math.floor(b / 5)
    const shifted = a + (row % 2) * 5
    if (b % 5 === 4 || shifted % 10 === 9) return tones[4]
    if (b % 5 === 0) return side === 'lit' ? '#fff0c6' : '#c29f92'
    return tones[Math.floor(4 * noise(Math.floor(shifted / 10), row))]
  }
}

export function planks(side: Side): Material {
  const tones = side === 'lit' ? ['#c98445', '#b87339', '#d99654', '#8a4d2e'] : ['#7d4a3d', '#734338', '#8a5343', '#4f2d35']
  return (a, b) => {
    if (a % 5 === 4) return tones[3]
    if (a % 5 === 0) return tones[2]
    return noise(a, Math.floor(b / 6)) > 0.86 ? tones[3] : tones[Math.floor(a / 5) % 2]
  }
}

export type Roofing = readonly [shine: string, color: string, dark: string, joint: string]
export const roofs = {
  red: ['#ff8d57', '#e4483c', '#b52e3a', '#742138'],
  green: ['#8ff0b0', '#2fae83', '#1d8370', '#0f4f53'],
  violet: ['#c5a8ff', '#8560cf', '#6544a8', '#3a2a68'],
  slate: ['#b9d3ee', '#6f8fbb', '#547097', '#333f68'],
  brown: ['#e0a566', '#a8643c', '#864a33', '#4e2a30'],
} as const satisfies Record<string, Roofing>

export function shingles([shine, color, dark, joint]: Roofing, side: Side): Material {
  return (a, b) => {
    const row = Math.floor(b / 5)
    const shifted = a + (row % 2) * 3
    if (b % 5 === 4) return joint
    if (b % 5 === 0) return side === 'lit' ? shine : color
    if (shifted % 6 === 5) return side === 'lit' ? dark : joint
    const worn = noise(Math.floor(shifted / 6), row) > 0.72
    return side === 'lit' ? (worn ? dark : color) : (worn ? joint : dark)
  }
}

export function thatch(side: Side): Material {
  const tones = side === 'lit' ? ['#ffe58a', '#efbd55', '#d99b41', '#a86a35'] : ['#c78d45', '#a76c3b', '#8f5637', '#633a34']
  return (a, b) => {
    if (b % 9 === 8 && noise(a, b) > 0.25) return tones[3]
    if (b % 9 === 0) return tones[0]
    return tones[Math.floor(3.4 * noise(a, Math.floor(b / 4)))]
  }
}

type Hall = {
  x: number, y: number // Front left corner on the ground.
  width: number, depth: number, height: number, rise: number, eave: number
  front: Material, side: Material
  roof: readonly [lit: Material, shaded: Material]
  trim: string
}
const drop = (width: number) => width / 6

// The gable faces the viewer, with a long shaded slope on the right.
export function gabled(brush: Brush, { x, y, width: w, depth: d, height: h, rise, eave, front, side, roof, trim }: Hall) {
  outlined(brush, part => {
    face(part, x + w, y + drop(w) - h, [d, -d], [0, h], side)
    face(part, x, y - h - rise, [w, drop(w)], [0, h + rise], (a, b) =>
      b < rise * Math.abs(2 * (a + 0.5) / w - 1) ? undefined : front(a, b))
  })
  outlined(brush, part => {
    const slope = 1 + eave / rise
    const ridge = { x: x + w / 2 - 2, y: y + drop(w) / 2 - h - rise + 1 }
    const right: Vector = [w / 2 * slope, (drop(w) / 2 + rise) * slope]
    const left: Vector = [-w / 2 * slope, (rise - drop(w) / 2) * slope]
    if (left[1] < -left[0]) face(part, ridge.x, ridge.y, [d + 3, -d - 3], left, roof[0])
    face(part, ridge.x, ridge.y, [d + 3, -d - 3], right, roof[1])
    part.line(ridge.x, ridge.y - 1, ridge.x + d + 3, ridge.y - d - 4, trim, 2)
    for (const end of [left, right]) {
      part.line(ridge.x - 1, ridge.y - 1, ridge.x + end[0] - 1, ridge.y + end[1] - 1, trim, 3)
      part.line(ridge.x - 1, ridge.y + 1, ridge.x + end[0] - 1, ridge.y + end[1] + 1, '#4c2a37', 1)
    }
  })
}

export function arch({ box }: Brush, x: number, y: number, width: number, height: number, frame: string, inside: string) {
  const r = width / 2
  for (let i = 0; i < width; i++) {
    const top = Math.round(r - Math.sqrt(Math.max(0, r * r - (i + 0.5 - r) ** 2)))
    const base = y + Math.round(drop(i))
    box(x + i, base - height + top - 2, 1, height - top + 2, ink)
    box(x + i, base - height + top - 1, 1, 2, frame)
    box(x + i, base - height + top + 1, 1, height - top - 1, i < 2 || i >= width - 2 ? frame : inside)
  }
}
