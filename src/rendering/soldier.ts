import { pixels } from './pixels.ts'
import { keep } from './keep.ts'

export const tile = 32
export const directions = 16
export const castleY = 8 * tile

export function atlas(): HTMLCanvasElement {
  const { ctx, canvas, box, line, oval } = pixels(tile * directions, castleY + 152)
  ctx.drawImage(keep(), 0, castleY)
  for (let age = 0; age < 5; age++) {
    const x = 152 + age * 16, y = castleY + 8
    const r = 2 + age
    const color = age < 2 ? '#ffffce' : '#ffcc3a'
    if (age < 3) {
      oval(x, y, 3 - age, 3 - age, '#ff9226')
      box(x - r, y, r * 2 + 1, 1, color)
      box(x, y - r, 1, r * 2 + 1, color)
    }
    for (const sign of [-1, 1]) {
      box(x + sign * r, y - r, 2, 2, color)
      box(x - sign * r, y + r, 1, 1, color)
    }
  }
  const ink = '#152035'
  for (let d = 0; d < directions; d++) {
    const angle = d * Math.PI * 2 / directions
    const dx = Math.cos(angle), dy = Math.sin(angle)
    for (let frame = 0; frame < 8; frame++) {
      ctx.save()
      ctx.translate(d * tile + 16, frame * tile + 23)
      const stride = [0, 2, 0, -2, 0, 0, 1, 0][frame]
      const y = -6 - (stride ? 1 : 0)
      const x = frame === 6 ? Math.round(dx * 2) : 0
      oval(0, -1, 5, 1, '#13243966')
      for (const s of [-1, 1]) {
        const foot = s * (dx * stride - dy * 2)
        box(foot - 1, -3 + s * dy * stride * 0.6, 3, 4, ink)
        box(foot - 1, -2 + s * dy * stride * 0.6, 2, 1, '#904930')
      }

      function sword() {
        const sx = x + dx * 3 - dy * 3
        const sy = y + dy * 2 + dx
        const extension = [4, 4, 4, 4, 2, 4, 9, 6][frame]
        const lift = [5, 4, 5, 4, 8, 7, 0, 2][frame]
        const tx = sx + dx * extension
        const ty = sy + dy * extension * 0.7 - lift
        line(sx - 1, sy - 1, tx - 1, ty - 1, ink, 3)
        line(sx, sy, tx, ty, '#d7f3ff', 2)
        line(sx, sy, tx, ty, '#ffffff', 1)
        box(sx - 1, sy - 1, 3, 3, '#ffb733')
      }
      if (dy < 0) sword()
      box(x - 4, y - 3, 9, 7, ink)
      box(x - 3, y - 2, 7, 5, '#126696')
      box(x - 2, y - 2, 3, 4, '#14c5dc')
      box(x - 3, y + 1, 7, 1, '#563533')
      box(x, y + 1, 2, 1, '#ffe14d')
      // Scarf trails behind the running direction.
      line(x, y - 1, x - dx * 6, y - dy * 4 + 1, '#10436c', 3)
      line(x, y - 1, x - dx * 6, y - dy * 4, '#00e9ed', 2)
      oval(x, y - 5, 5, 5, ink)
      oval(x, y - 5, 4, 4, '#72869e')
      oval(x - 1, y - 6, 3, 3, '#c6e1ea')
      box(x - 2, y - 8, 3, 1, 'white')
      if (dy > -0.5) {
        box(x + dx * 2 - 3, y - 5, 7, 3, ink)
        box(x + dx * 2 - 2, y - 5, 1, 2, '#fdf6ce')
        box(x + dx * 2 + 1, y - 5, 1, 2, '#fdf6ce')
        box(x + dx * 2 - 3, y - 6, 7, 1, '#f3ffff')
      }
      box(x - 2, y - 11, 5, 3, ink)
      box(x - 1, y - 12, 3, 4, '#009acf')
      line(x, y - 12, x - dx * 4, y - 12 - dy, '#114371', 3)
      line(x, y - 12, x - dx * 4, y - 12 - dy, '#32f4fa', 2)
      if (dy >= 0) sword()
      ctx.restore()
    }
  }
  return canvas
}
