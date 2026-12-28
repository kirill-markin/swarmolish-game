import type { MaterialRecipe as StructureMaterial } from '../content/materials.ts'
import { gold, ink, light, type Brush } from './masonry.ts'
import { pixels } from './pixels.ts'

// Buildings share the keep's oblique view: fronts fall one pixel in six, sides climb to the right.
export const site = { width: 144, height: 152, x: 72, y: 115 }
type Vector = readonly [number, number]
// Colors a pixel by its position along a face. Undefined leaves a hole.
export type Material = (a: number, b: number) => string | undefined

export function siteTile(): Brush {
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
export type Side = keyof typeof stones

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

export function wallSurface(material: StructureMaterial, side: Side): Material {
  if (material === 'wood') return planks(side)
  if (material === 'stone') return masonry(side)
  const tones = side === 'lit' ? ['#d77951', '#bd5d48', '#e89261', '#f9aa76', '#794747']
    : ['#a75051', '#8e4251', '#b96057', '#c57b69', '#573444']
  return (a, b) => {
    const row = Math.floor(b / 4)
    const x = a + (row % 2) * 4
    if (b % 4 === 3 || x % 8 === 7) return tones[4]
    if (b % 4 === 0) return tones[3]
    return tones[Math.floor(3 * noise(Math.floor(x / 8), row))]
  }
}

// Plaster between dark posts and rails, with a brace in every other panel.
export function timbered(side: Side, panel: number, storey: number, plaster: readonly [string, string]): Material {
  const beam = side === 'lit' ? '#7c4630' : '#4c2c38', shine = side === 'lit' ? '#a8683f' : '#653c43'
  return (a, b) => {
    const row = ((b % storey) + storey) % storey, across = a % panel
    if (row < 2 || across < 2) return row === 0 || across === 0 ? shine : beam
    const climb = Math.round((across - 2) * (storey - 2) / (panel - 2))
    if (Math.floor(a / panel) % 2 && Math.abs(storey - 1 - row - climb) < 1.5) return beam
    return row === 2 || noise(a, b) > 0.93 ? plaster[1] : plaster[0]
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

export type Hall = {
  x: number, y: number // Front left corner on the ground.
  width: number, depth: number, height: number, rise: number, eave: number
  front: Material, side: Material
  roof: readonly [lit: Material, shaded: Material]
  trim: string
}
export const drop = (width: number) => width / 6

// Center the footprint on the site.
export function corner(width: number, depth: number) {
  return { x: -Math.round((width + depth) / 2), y: Math.round(depth / 2 - width / 12) }
}

// The ridge runs along the front, leaving a gable on the right.
export function longhouse(brush: Brush, { x, y, width: w, depth: d, height: h, rise, eave, front, side, roof, trim }: Hall) {
  outlined(brush, part => {
    face(part, x + w, y + drop(w) - h - rise, [d, -d], [0, h + rise], (a, b) =>
      b < rise * Math.abs(2 * (a + 0.5) / d - 1) ? undefined : side(a, b))
    face(part, x, y - h, [w, drop(w)], [0, h], front)
    face(part, x, y - h, [w, drop(w)], [0, 3], () => '#2c1d3c66')
  })
  outlined(brush, part => {
    const slope = (d / 2 + rise + eave) / (d / 2 + rise)
    const u: Vector = [w + 5, drop(w + 5)]
    const top = { x: x - 2 + d / 2, y: y - d / 2 - h - rise }
    const right = { x: x + w + 3, y: y + drop(w + 3) - h }
    part.line(right.x + d / 2, right.y - d / 2 - rise, right.x + d - 2, right.y - d + 1, ink, 4)
    part.line(right.x + d / 2, right.y - d / 2 - rise, right.x + d - 2, right.y - d, trim, 2)
    face(part, top.x, top.y, u, [-d / 2 * slope, (d / 2 + rise) * slope], roof[0])
    part.line(top.x, top.y - 1, top.x + u[0], top.y + u[1] - 1, trim, 2)
    part.line(top.x + u[0], top.y + u[1], top.x + u[0] - d / 2 * slope, top.y + u[1] + (d / 2 + rise) * slope, trim, 2)
  })
}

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

export function pane(brush: Brush, x: number, y: number, width: number, height: number) {
  outlined(brush, part => {
    const across: Vector = [width, drop(width)]
    face(part, x, y, across, [0, height], (a, b) =>
      a === Math.floor(width / 2) ? '#5b3132' : b < height / 2 ? gold : '#eb6a26')
    face(part, x - 1, y + height, [width + 3, drop(width + 3)], [0, 1], () => light)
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

export function door(brush: Brush, x: number, y: number, width: number, height: number, color: string, shade: string) {
  const { box } = brush
  arch(brush, x, y, width, height, '#e8c393', ink)
  for (let i = 2; i < width - 2; i++) {
    const base = y + Math.round(drop(i))
    box(x + i, base - height + 4, 1, height - 4, i % 3 === 1 ? shade : color)
  }
  box(x + width - 5, y - Math.round(height / 2) + 1, 2, 2, gold)
}

export function chimney(brush: Brush, x: number, y: number, height: number) {
  const top = y - height
  outlined(brush, part => {
    face(part, x, top, [6, 1], [0, height], (a, b) =>
      b % 3 === 2 || (a + Math.floor(b / 3) * 2) % 6 === 5 ? '#7c4f50' : '#c98a68')
    face(part, x + 6, top + 1, [4, -4], [0, height], (_, b) =>
      b % 3 === 2 ? '#573845' : '#8e6063')
    face(part, x - 1, top - 1, [8, 1], [0, 2], () => '#c58e69')
    face(part, x + 7, top, [5, -5], [0, 2], () => '#8e6063')
    face(part, x - 1, top - 1, [8, 1], [5, -5], (a, b) =>
      a > 0 && a < 7 && b > 0 && b < 4 ? '#56363e' : light)
  })
}

export function barrel({ box, oval }: Brush, x: number, y: number) {
  box(x - 4, y - 10, 9, 11, ink)
  box(x - 3, y - 9, 7, 9, '#a9612f')
  box(x - 2, y - 9, 2, 9, '#dd9448')
  box(x - 3, y - 7, 7, 1, '#59384a')
  box(x - 3, y - 3, 7, 1, '#59384a')
  oval(x, y - 10, 3, 1, '#e8b06b')
}

export function crate(brush: Brush, x: number, y: number, size: number) {
  const depth = Math.ceil(size / 3)
  const top = y - size
  const across: Vector = [size, drop(size)]
  const side: Vector = [depth, -depth]
  const wood = planks('shaded')
  outlined(brush, part => {
    face(part, x, top, across, side, (_, b) => b === 0 ? '#f3bd74' : '#dc9a58')
    face(part, x + size, top + across[1], side, [0, size], wood)
    face(part, x, top, across, [0, size], (a, b) => {
      if (a === 0 || a === size - 1 || b === 0 || b === size - 1) return '#e6ab61'
      return Math.abs(a - b) < 1 ? '#a4653b' : '#c07a3d'
    })
  })
}

export function log({ box, line, oval }: Brush, x: number, y: number, length: number) {
  const end = y + drop(length)
  line(x, y - 4, x + length, end - 4, ink, 5)
  line(x, y - 3, x + length - 1, end - 3, '#8a4d30', 4)
  line(x, y - 3, x + length - 1, end - 3, '#c47c45', 1)
  oval(x, y - 1, 3, 3, ink)
  oval(x, y - 1, 2, 2, '#f0bf7d')
  box(x, y - 1, 1, 1, '#a9612f')
}

export function pennant({ box, oval }: Brush, x: number, y: number, height: number, color: string, shine: string) {
  box(x - 1, y - height, 3, height, ink)
  box(x, y - height, 1, height, '#e5a859')
  oval(x, y - height, 2, 2, ink)
  oval(x, y - height, 1, 1, gold)
  for (let i = 0; i < 15; i++) {
    const top = y - height + 3 + Math.round(1.2 * Math.sin(i / 3)), cut = Math.max(0, i - 8)
    box(x + 2 + i, top - 1, 1, 10 - cut, ink)
    box(x + 2 + i, top, 1, 8 - cut, color)
    box(x + 2 + i, top, 1, 2, shine)
  }
}

export function banner({ box }: Brush, x: number, y: number, height: number, color: string, dark: string) {
  box(x - 5, y - 1, 11, 3, ink)
  box(x - 4, y, 9, 1, gold)
  for (let i = -4; i <= 4; i++) {
    const length = height - 2 * Math.abs(Math.abs(i) - 2)
    box(x + i, y + 2, 1, length + 1, ink)
    if (Math.abs(i) < 4) box(x + i, y + 2, 1, length, i < 1 ? color : dark)
  }
}

// A crossbowman behind a parapet or window, drawn from the waist up.
export function lookout({ box, oval, line }: Brush, x: number, y: number, side: -1 | 1) {
  box(x - 4, y - 5, 9, 6, ink)
  box(x - 3, y - 4, 7, 5, '#a72a3b')
  box(x - 3, y - 4, 3, 4, '#e6463c')
  oval(x, y - 9, 4, 4, ink)
  oval(x, y - 9, 3, 3, '#8f90a4')
  box(x - 2, y - 12, 3, 2, '#e8edf0')
  box(x - 2, y - 9, 5, 3, '#eab675')
  box(x - 2, y - 9, 1, 2, ink)
  box(x + 2, y - 9, 1, 2, ink)
  box(x - 3, y - 10, 7, 1, gold)
  line(x + side * 2, y - 3, x + side * 9, y - 4, ink, 3)
  line(x + side * 2, y - 2, x + side * 9, y - 3, '#d58a46', 1)
  line(x + side * 7, y - 8, x + side * 8, y + 1, '#fff1be', 1)
}
