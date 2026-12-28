import type { MaterialRecipe as Material } from '../content/materials.ts'
import { random, type pixels } from './pixels.ts'

export type Brush = ReturnType<typeof pixels>
export const ink = '#292237', light = '#ffedbf', gold = '#ffcb44'
const sandstone = [
  ['#ffdfa6', '#efd09c', '#f8d7a4', '#eac396'],
  ['#dcb08a', '#d2a688', '#e6bc90', '#d5ad91'],
  ['#a08180', '#ae8b83', '#907688', '#a88a89'],
  ['#6b5972', '#806579', '#74607a', '#856e80'],
]
const brick = [
  ['#d77951', '#c36649', '#e28761', '#ce6d51'], ['#b8614f', '#af574a', '#b75951', '#c16d58'],
  ['#934854', '#a65359', '#8d4754', '#a35b61'], ['#624057', '#774957', '#784a5b', '#744350'],
]
const timber = [
  ['#d8a268', '#c68b51', '#cd995e', '#e0aa67'], ['#ad7047', '#bd8155', '#b77846', '#b98257'],
  ['#905943', '#a36a4e', '#925441', '#aa7051'], ['#673d3c', '#77483f', '#7a493d', '#754541'],
]
const courses = { wood: timber, brick, stone: sandstone }
const joints = {
  wood: ['#936041', '#794a3c', '#5b3a3b', '#442b38'],
  brick: ['#8c4c49', '#77444c', '#673c4e', '#4c3145'],
  stone: ['#b48467', '#a87865', '#70586b', '#4b405e'],
}

// Offset each column of a stone course by its projected distance from the back.
export function stonework({ box }: Brush, x: number, y: number, width: number, height: number,
  profile: (i: number) => number, shade: (i: number) => number, material: Material) {
  const rand = random(83 + x)
  box(x - 1, y + profile(0), 1, height, ink)
  box(x + width, y + profile(width - 1), 1, height, ink)
  const course = material === 'brick' ? 4 : 5
  for (let row = 0; row < height; row += course) {
    let tone = 0
    for (let i = 0; i < width; i++) {
      const seam = material === 'wood' ? i % 5 === 4 : (i + row) % (2 * course) === 0
      if (!i || seam) tone = rand(4)
      const top = y + row + profile(i)
      const band = shade(i)
      box(x + i, top, 1, Math.min(course, height - row), joints[material][band])
      if (seam && i > 0) continue
      box(x + i, top, 1, Math.min(course - 1, height - row), courses[material][band][tone])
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

export function roundTower(brush: Brush, x: number, top: number, radius: number, height: number, material: Material) {
  const { box, oval } = brush
  const curve = (i: number) => Math.round(0.52 * Math.sqrt(i * (2 * radius - i)))
  const shade = (i: number) => i < radius * 0.18 ? 1 : i < radius * 0.85 ? 0 : i < radius * 1.3 ? 1 : i < radius * 1.7 ? 2 : 3

  function rim(y: number, r: number) {
    oval(x, y, r + 1, Math.round(r * 0.52), ink)
    for (let i = -r; i <= r; i++) {
      const edge = y + Math.round(0.52 * Math.sqrt(r * r - i * i))
      const band = shade(i + radius)
      box(x + i, edge - 1, 1, 7, ink)
      box(x + i, edge, 1, 4, courses[material][band][1])
      box(x + i, edge, 1, 1, band < 2 ? light : '#cfac9b')
      box(x + i, edge + 3, 1, 1, joints[material][band])
    }
  }
  rim(top + height - 5, radius + 2)
  stonework(brush, x - radius, top, 2 * radius + 1, height - 5, curve, shade, material)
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
