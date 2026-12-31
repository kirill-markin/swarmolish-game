import { ink, light, type Brush } from './masonry.ts'

export function horn({ box }: Brush, x: number, y: number, dx: number, dy: number, height: number) {
  let previous = y
  for (let j = 0; j <= height; j++) {
    const t = j / height
    const curve = height * (.54 * Math.sin(t * 2.2) + .1 * t)
    const u = x + dx * curve
    const v = y + dy * curve - j
    const rows = Math.max(1, Math.round(previous) - Math.round(v))
    const r = Math.round(height * .26 * (1 - t))
    box(u - r - 1, v - 1, 2 * r + 3, rows + 1, ink)
    box(u - r, v, r * 2 + 1, rows, j % 5 ? '#b76542' : '#78384b')
    box(u - r, v, r + 1, rows, j % 5 ? '#ffcd80' : '#d68653')
    box(u - r, v, 1, rows, light)
    previous = v
  }
}
