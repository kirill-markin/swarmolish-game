import type { Race, Tier } from '../content/races.ts'
import { gold, ink, light, type Brush } from './masonry.ts'
import { helm } from './plate.ts'

// A tapering, hooked horn. Light stays on the left even on the opposite horn.
export function horn({ box }: Brush, x: number, y: number, side: number, height: number) {
  for (let j = 0; j <= height; j++) {
    const t = j / height
    const u = x + side * height * (.54 * Math.sin(t * 2.2) + .1 * t)
    const r = Math.round(height * .26 * (1 - t))
    box(u - r - 1, y - j - 1, 2 * r + 3, 2, ink)
    box(u - r, y - j, r * 2 + 1, 1, j % 5 ? '#b76542' : '#78384b')
    box(u - r, y - j, r + 1, 1, j % 5 ? '#ffcd80' : '#d68653')
    box(u - r, y - j, 1, 1, light)
  }
}

function crown({ box }: Brush, x: number, y: number) {
  const height = (i: number) => 4 + Math.max(0, 7 - Math.abs(i) * 2, Math.abs(i) * 2 - 15)
  for (let i = -10; i <= 10; i++) {
    const h = height(i)
    box(x + i - 1, y - h - 1, 3, h + 4, ink)
  }
  for (let i = -10; i <= 10; i++) {
    const h = height(i)
    box(x + i, y - h, 1, h + 1, i < 3 ? gold : '#de722d')
    box(x + i, y - h, 1, 2, light)
  }
  box(x - 2, y - 5, 5, 5, '#a71935')
  box(x - 1, y - 5, 2, 2, '#fff0d6')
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
    if (tier === 2) crown(brush, x, y - 7)
    return
  }

  const size = 9 + tier * 2
  for (const s of [-1, 1]) {
    const ear = x + s * size
    line(ear, y, ear + s * 7, y - 5, ink, 3)
    line(ear, y + 1, ear + s * 6, y - 4, '#ff6841', 1)
    horn(brush, ear - s * 2, y - 4, s, 9 + 5 * tier)
  }
  oval(x, y, size + 1, 11, ink)
  oval(x, y - 1, size, 9, tier === 1 ? '#5d426e' : '#ab203d')
  oval(x - 2, y - 4, size - 3, 5, tier === 1 ? '#a07095' : '#f64a25')
  if (tier === 2) crown(brush, x, y - 7)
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
