import type { Race, Tier } from '../content/races.ts'
import { projection } from '../world.ts'
import { gold, ink, light, type Brush } from './masonry.ts'
import { helm } from './plate.ts'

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

function crown({ box }: Brush, x: number, y: number, dx: number, dy: number) {
  const facing = Math.atan2(dx, dy)
  const columns = Array.from({ length: 21 }, (_, i) => {
    const side = i - 10
    const angle = Math.asin(side / 10.1)
    const around = angle - facing
    const front = Math.cos(around)
    const v = y - Math.round(2 * (1 - Math.cos(angle)))
    const h = 4 + Math.round(3 * Math.max(0, Math.cos(6 * around)) + 4 * Math.max(0, front) ** 16)
    return { side, front, v, h }
  })
  for (const { side, v, h } of columns) {
    box(x + side - 1, v - h - 1, 3, h + 4, ink)
  }
  for (const { side, front, v, h } of columns) {
    box(x + side, v - h, 1, h + 1, side < 3 ? gold : '#de722d')
    box(x + side, v - h, 1, 2, light)
    if (front > .967) box(x + side, v - 4, 1, 4, '#a71935')
    if (front > .99 && side < dx * 10) box(x + side, v - 4, 1, 2, '#fff0d6')
  }
}

export function head(brush: Brush, race: Race, tier: Tier, x: number, y: number, dx: number, dy: number) {
  const { oval, box, line } = brush
  if (race === 'humans') {
    if (tier === 0) {
      oval(x, y, 11, 11, ink)
      oval(x, y - 2, 10, 8, '#76839e')
      oval(x - 3, y - 5, 6, 4, '#c9e2ed')
      oval(x, y, 14, 4, ink)
      oval(x, y - 1, 13, 3, '#9aafbd')
      box(x - 10, y - 3, 11, 2, '#f4ffff')
      if (dy > -.5) {
        box(x + dx * 4 - 6, y + 4, 13, 5, '#be6442')
        for (const s of [-1, 1]) box(x + dx * 4 + s * 3 - 1, y + 3, 2, 3, ink)
      }
      return
    }
    helm(brush, x, y, dx, dy, 0)
    if (tier === 2) crown(brush, x, y - 7, dx, dy)
    return
  }

  const size = 9 + tier * 2
  const near = dx < 0 ? -1 : 1
  function ear(s: number) {
    const across = -s * dy
    const depth = s * dx * projection / 3
    const u = x + across * size
    const v = y + depth * size
    line(u, v, u + across * 7, v + depth * 7 - 5, ink, 3)
    line(u, v + 1, u + across * 6, v + depth * 6 - 4, '#ff6841', 1)
    horn(brush, u - across * 2, v - depth * 2 - 4, across - dx * .28, depth, 9 + 5 * tier)
  }
  ear(-near)
  oval(x, y, size + 1, 11, ink)
  oval(x, y - 1, size, 9, tier === 1 ? '#5d426e' : '#ab203d')
  oval(x - 2, y - 4, size - 3, 5, tier === 1 ? '#a07095' : '#f64a25')
  ear(near)
  if (tier === 2) crown(brush, x, y - 7, dx, dy)
  if (dy < -.42) return
  const nose = x + Math.round(dx * (size - 3))
  oval(nose, y + 4, 7, 6, ink)
  for (const s of [-1, 1]) {
    if (dx * s > .82) continue
    line(nose - 1, y, nose + s * 7 - 1, y - 3, ink, 4)
    line(nose + s, y + 1, nose + s * 6, y - 1, '#ffb21a', 2)
    box(nose + s * 3, y + 1, 2, 2, '#ffffbc')
    box(nose + s * 4, y + 5, 2, 4, light)
  }
  box(nose - 2, y + 6, 5, 1, '#fd5029')
}
