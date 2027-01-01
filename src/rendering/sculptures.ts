import { sculptures, sculptureVariants } from '../content/ornaments.ts'
import type { pixels } from './pixels.ts'

// Projected vertices are relative to the plinth center, with height positive upward.
export function paintSculpture({ box }: ReturnType<typeof pixels>, x: number, y: number, variant: number, scale: number) {
  function face(color: string, ...points: number[]) {
    const heights = points.filter((_, i) => i % 2)
    const top = Math.ceil(Math.max(...heights) * scale)
    for (let row = Math.floor(Math.min(...heights) * scale); row < top; row++) {
      const h = (row + .5) / scale
      const edges: number[] = []
      for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
        const a = points[j + 1], b = points[i + 1]
        if ((a > h) === (b > h)) continue
        edges.push(Math.round(scale * (points[j] + (points[i] - points[j]) * (h - a) / (b - a))))
      }
      edges.sort((a, b) => a - b)
      for (let i = 0; i < edges.length; i += 2) box(x + edges[i], y - row - 1, edges[i + 1] - edges[i], 1, color)
    }
  }

  const kind = sculptures[Math.floor(variant / sculptureVariants)]
  const style = variant % sculptureVariants
  const shade = '#2c223a', dark = '#45344f', stone = ['#65516d', '#65566e', '#725469'][style]
  const light = '#99819a', glint = '#c9adb2', bronze = '#a0573e', copper = '#e39a61', fire = '#ff873b'
  function step(r: number, bottom: number, top: number) {
    face(dark, -r, bottom, 0, bottom - r / 2, 0, top - r / 2, -r, top)
    face(shade, 0, bottom - r / 2, r, bottom, r, top, 0, top - r / 2)
    face(light, -r, top, 0, top + r / 2, r, top, 0, top - r / 2)
    face(stone, 0, top - r / 2, 0, top + r / 2, r, top)
  }
  step(8, 0, 3)
  step(6, 3, 5)
  if (kind === 'obelisk') {
    const h = [25, 22, 24][style], w = [4, 5, 3][style]
    face(dark, -5, 5, -w, h, 0, h - w / 2, 0, 2.5)
    face(shade, 5, 5, w, h, 0, h - w / 2, 0, 2.5)
    face(stone, -5, 5, -w, h, 0, h - w / 2, -3, 13)
    face(light, -w, h, 0, 31 - style, 0, h - w / 2)
    face(stone, w, h, 0, 31 - style, 0, h - w / 2)
    for (const s of [-1, 1]) {
      face(s < 0 ? copper : bronze, 0, h - w / 2, s * w, h, s * w, h - 1, 0, h - w / 2 - 1)
      face(bronze, 0, 3, s * 5, 5.5, s * 5, 10 + style, s * 3, 6)
    }
    const a = [16, 14, 17][style]
    face(shade, -4, a, -2.5, a + 4, -.5, a - 1, -2.5, 8)
    face(fire, -3.5, a, -2.5, a + 2, -1, a - 1, -2.5, 10)
    if (style === 0) face(dark, -2.5, a + 1, -1.8, a - 1, -2.5, a - 3)
    if (style === 1) face(fire, -5, 18, -2.5, 15, -.5, 17, -2.5, 13)
    if (style === 2) face(fire, -4, 14, -2.5, 12, -1, 13, -2.5, 10)
    return
  }

  const winged = kind === 'gargoyle'
  const z = winged ? 7 : 12
  step(4, 5, z)
  face(bronze, -4, 7, 0, 5, 4, 7, 4, 8, 0, 6, -4, 8)
  step(6, z, z + 2)
  if (kind === 'brazier') {
    const r = 8 + style
    face(dark, -r, 19, r, 19, 5, 13, 0, 11, -5, 13)
    face(shade, 0, 11, r, 19, 5, 13)
    face(bronze, -r, 19, 0, 19 - r / 2, r, 19, r, 17, 0, 17 - r / 2, -r, 17)
    face(copper, -r, 19, 0, 19 + r / 2, r, 19, 0, 19 - r / 2)
    face(shade, 1 - r, 19, 0, 18.5 + r / 2, r - 1, 19, 0, 19.5 - r / 2)
    const tip = [-4, 2, 5][style], h = [28, 31, 27][style]
    face('#b53e2c', -6, 19, -7, 25 - style, -4, 22, -3, 25, tip, h, 2, 24, 2, 21, 6, 25, 5, 18, 0, 16)
    face(fire, -5, 19, -6, 23, -3, 21, -2, 24, tip, h, 1, 23, 1, 20, 4, 22, 3, 18, 0, 16)
    face('#ffd171', -3, 18, 0, 22, 2, 18, 0, 17)
    return
  }

  for (const s of [-1, 1]) {
    const lit = s < 0 ? stone : dark
    if (winged) {
      const w = s * [12, 14, 10][style], h = [28, 24, 31][style]
      face(shade, 2 * s, 14, 6 * s, h - 4, w, h, w - 2 * s, h - 8, w, 12, 8 * s, 15, 5 * s, 10)
      face(lit, 2 * s, 14, 6 * s, h - 4, w, h, 8 * s, h - 6)
      face(s < 0 ? light : stone, 2 * s, 14, 6 * s, h - 4, w, h, 7 * s, h - 5)
      face(lit, 6 * s, 14, w, h, w, 12, 9 * s, 17)
      face(light, w, h, w - 2 * s, h - 5, w - s, h - 4)
      face(lit, 0, 11, 6 * s, 15, 7 * s, 10, 4 * s, 8, s, 7)
      face(light, s, 8, 3 * s, 10, 5 * s, 9, 3 * s, 7)
    } else {
      const w = s * [10, 13, 9][style], t = s * [7, 14, 3][style]
      face(dark, 3 * s, 19, w, 23, w, 28 - style * 2, t, 31, w - 3 * s, 25, 3 * s, 24)
      face(light, 3 * s, 23, w - s, 24, w, 28 - style * 2, t, 31, w - 3 * s, 25, 3 * s, 24)
      face(bronze, 4 * s, 20, 7 * s, 21.5, 6 * s, 25, 4 * s, 24)
      face(copper, 5 * s, 22, 7 * s, 23, 6 * s, 25, 4 * s, 24)
    }
    face(lit, 0, z - 1, s * 8, z + 3, s * 4, z + 7, 0, z + 8)
    face(s < 0 ? light : stone, 0, z + 2, s * 8, z + 3, s * 4, z + 7)
  }
  const h = winged ? 18 : 21
  face(dark, -5, h + 2, 0, h + 5, 5, h + 2, 4, h - 4, 0, h - 7, -4, h - 4)
  face(stone, -5, h + 2, 0, h + 5, 5, h + 2, 0, h)
  face(light, -5, h + 2, 0, h + 5, 2, h + 4, 0, h + 1)
  for (const s of [-1, 1]) {
    face(shade, 0, h - 2, s * 6, h + 1, s * 4, h - 3, s, h - 4)
    face(copper, s, h - 2, 4 * s, h - 1, 3 * s, h - 2.5, s, h - 3)
    face(s < 0 ? light : stone, 0, h - 1, s * 6, h + 3, s * 5, h + .5, 0, h - 2)
    face(s < 0 ? stone : shade, 0, h - 4, 4 * s, h - 3, 0, h - 7)
  }
  face(glint, 0, h, -1, h - 4, 1, h - 4)
}
