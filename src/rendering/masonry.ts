import { random, type pixels } from './pixels.ts'

export type Brush = ReturnType<typeof pixels>
export const ink = '#292237', light = '#ffedbf', gold = '#ffcb44'
const courses = [
  ['#ffdfa6', '#efd09c', '#f8d7a4', '#eac396'],
  ['#dcb08a', '#d2a688', '#e6bc90', '#d5ad91'],
  ['#a08180', '#ae8b83', '#907688', '#a88a89'],
  ['#6b5972', '#806579', '#74607a', '#856e80'],
]
const joints = ['#b48467', '#a87865', '#70586b', '#4b405e']

// Offset each column of a stone course by its projected distance from the back.
export function stonework({ box }: Brush, x: number, y: number, width: number, height: number,
  profile: (i: number) => number, shade: (i: number) => number) {
  const rand = random(83 + x)
  box(x - 1, y + profile(0), 1, height, ink)
  box(x + width, y + profile(width - 1), 1, height, ink)
  for (let row = 0; row < height; row += 5) {
    let tone = 0
    for (let i = 0; i < width; i++) {
      const seam = (i + row) % 10 === 0
      if (!i || seam) tone = rand(4)
      const top = y + row + profile(i)
      const band = shade(i)
      box(x + i, top, 1, 5, joints[band])
      if (seam && i > 0) continue
      box(x + i, top, 1, 4, courses[band][tone])
      box(x + i, top, 1, 1, band < 2 ? '#ffefbc80' : '#f2be9c44')
    }
  }
  for (let i = 0; i < width; i++) {
    const top = y + profile(i)
    box(x + i, top, 1, 4, '#32203f88')
    box(x + i, top + height - 3, 1, 3, '#36234470')
    box(x + i, top + height, 1, 1, ink)
  }
}

export function roundTower(brush: Brush, x: number, top: number, radius: number, height: number) {
  const { box, oval } = brush
  const curve = (i: number) => Math.round(0.52 * Math.sqrt(i * (2 * radius - i)))
  const shade = (i: number) => i < radius * 0.18 ? 1 : i < radius * 0.85 ? 0 : i < radius * 1.3 ? 1 : i < radius * 1.7 ? 2 : 3

  function rim(y: number, r: number) {
    oval(x, y, r + 1, Math.round(r * 0.52), ink)
    for (let i = -r; i <= r; i++) {
      const edge = y + Math.round(0.52 * Math.sqrt(r * r - i * i))
      const band = shade(i + radius)
      box(x + i, edge - 1, 1, 7, ink)
      box(x + i, edge, 1, 4, courses[band][1])
      box(x + i, edge, 1, 1, band < 2 ? light : '#cfac9b')
      box(x + i, edge + 3, 1, 1, joints[band])
    }
  }
  rim(top + height - 5, radius + 2)
  stonework(brush, x - radius, top, 2 * radius + 1, height - 5, curve, shade)
  rim(top - 3, radius + 1)
}

export function battlement({ box }: Brush, x: number, y: number, width: number, depth: number, height: number) {
  const rows = Array.from({ length: depth }, (_, j) => x + Math.round(2 * (1 - j / (depth - 1))))
  for (const [j, left] of rows.entries()) {
    box(left - 1, y + j - 1, width + 2, height + 3, ink)
    box(left, y + j, width, height + 1, '#896878')
  }
  for (const [j, left] of rows.entries()) {
    box(left, y + j, width, 1, j ? '#f5cf98' : light)
    box(left, y + j, 1, 1, light)
  }
  box(x, y + depth, width, height, '#be8c72')
  box(x, y + depth, width - 1, height - 1, '#dfb38b')
  box(x, y + depth - 1, width, 1, light)
}
