import { projection } from '../world.ts'
import { ink, type Brush } from './masonry.ts'

export type Joint = readonly [forward: number, side: number, height: number]
export type Colors = readonly [dark: string, middle: string, light: string]

export function model(brush: Brush, angle: number) {
  const { box, line, oval } = brush
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const near = cos < 0 ? -1 : 1
  function point([f, s, h]: Joint) {
    return { x: Math.round(cos * f - sin * s), y: Math.round((sin * f + cos * s) * projection - h) }
  }
  function beam(a: Joint, b: Joint, width: number, [dark, middle, light]: Colors) {
    const p = point(a), q = point(b), r = Math.floor(width / 2)
    line(p.x - r - 1, p.y - r - 1, q.x - r - 1, q.y - r - 1, ink, width + 2)
    line(p.x - r, p.y - r, q.x - r, q.y - r, dark, width)
    line(p.x - r, p.y - r, q.x - r, q.y - r, middle, Math.max(1, width - 1))
    if (width > 2) line(p.x - r, p.y - r, q.x - r, q.y - r, light, 1)
  }
  function volume(at: Joint, rx: number, ry: number, [dark, middle, light]: Colors) {
    const { x, y } = point(at)
    oval(x, y, rx + 1, ry + 1, ink)
    oval(x, y, rx, ry, dark)
    oval(x - Math.round(rx / 5), y - 1, Math.max(1, rx - 1), Math.max(1, ry - 1), middle)
    oval(x - Math.max(1, Math.round(rx / 3)), y - Math.max(1, Math.round(ry / 2)),
      Math.max(1, Math.round(rx * .42)), Math.max(0, Math.round(ry * .28)), light)
  }
  function plane(vertices: readonly Joint[], color: string) {
    const screen = vertices.map(point)
    const top = Math.min(...screen.map(p => p.y)), bottom = Math.max(...screen.map(p => p.y))
    for (let y = top; y < bottom; y++) {
      const edges = screen.flatMap((p, i) => {
        const q = screen[(i + 1) % screen.length]
        if (y + .5 < Math.min(p.y, q.y) || y + .5 >= Math.max(p.y, q.y)) return []
        return [p.x + (q.x - p.x) * (y + .5 - p.y) / (q.y - p.y)]
      }).sort((a, b) => a - b)
      for (let i = 0; i + 1 < edges.length; i += 2) box(Math.ceil(edges[i]), y, Math.ceil(edges[i + 1]) - Math.ceil(edges[i]), 1, color)
    }
  }
  function plate(vertices: readonly Joint[], edge: string, color: string) {
    plane(vertices, color)
    for (let i = 0; i < vertices.length; i++) {
      const p = point(vertices[i]), q = point(vertices[(i + 1) % vertices.length])
      line(p.x, p.y, q.x, q.y, edge, 1)
    }
  }
  return { cos, sin, near, point, beam, volume, plane, plate }
}

export type Model = ReturnType<typeof model>
export const leather = ['#493044', '#935435', '#e3ad6f'] as const
export const steel = ['#41516b', '#93acbc', '#eaf5e9'] as const
export const brass = ['#794431', '#cf8a38', '#ffe398'] as const
export const ash = ['#392436', '#755069', '#c1878b'] as const
export const ember = ['#622639', '#db4e2f', '#ffbc66'] as const
export const teal = ['#194456', '#237f88', '#88e9ce'] as const
