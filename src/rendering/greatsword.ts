import type { Point } from '../world.ts'
import { gold, ink, light, type Brush } from './masonry.ts'

export const silver = { edge: '#f4ffff', face: '#b8daed', shade: '#6380ac' }
export const glowing = { edge: '#fffbc0', face: '#ffce54', shade: '#fc7134' }

export function greatsword({ box, line, oval }: Brush, hand: Point, tip: Point, { edge, face, shade }: typeof silver) {
  const dx = tip.x - hand.x, dy = tip.y - hand.y
  const length = Math.hypot(dx, dy)
  const ux = dx / length, uy = dy / length
  const x = hand.x + ux * 7, y = hand.y + uy * 7
  const endX = hand.x - ux * 9, endY = hand.y - uy * 9
  line(endX - 2, endY - 2, x - 2, y - 2, ink, 5)
  line(endX - 1, endY - 1, x - 1, y - 1, '#ac4a35', 3)
  oval(endX, endY, 3, 3, ink)
  oval(endX, endY, 2, 2, gold)
  box(endX - 1, endY - 1, 2, 2, light)

  // Rasterize the two bevels in blade space so diagonal edges stay pixel sharp.
  for (let v = Math.min(0, dy) - 6; v <= Math.max(0, dy) + 6; v++) {
    for (let u = Math.min(0, dx) - 6; u <= Math.max(0, dx) + 6; u++) {
      const along = u * ux + v * uy
      if (along < 7 || along > length + 1) continue
      const across = (v * ux - u * uy) * (ux > uy ? 1 : -1)
      const half = Math.min(4.5 - 1.2 * along / length, (length - along) * .52)
      const inset = half - Math.abs(across)
      if (inset < -1.6) continue
      const color = inset < 0 ? ink : inset < 1 ? edge : Math.abs(across) < .7 ? '#ffffff' : across < 0 ? face : shade
      box(hand.x + u, hand.y + v, 1, 1, color)
    }
  }

  for (const [size, color] of [[5, ink], [3, '#c46a2d'], [1, light]] as const) {
    for (const side of [-1, 1]) {
      const offset = (size - 1) / 2
      line(x - offset, y - offset, x + uy * side * 8 + ux * 2 - offset,
        y - ux * side * 8 + uy * 2 - offset, color, size)
    }
  }
  oval(x, y, 4, 4, ink)
  oval(x, y, 3, 3, gold)
  oval(x, y, 2, 2, '#c11c33')
  box(x - 1, y - 1, 2, 2, '#ff8152')
  box(x - 1, y - 1, 1, 1, light)
}

export function cleave({ line }: Brush, hand: Point, tip: Point, raised: Point) {
  const steps = Math.ceil(Math.hypot(raised.x - tip.x, raised.y - tip.y))
  for (let j = 0; j < steps; j++) {
    const t = j / steps
    const x = tip.x + (raised.x - tip.x) * t + Math.sign(tip.x) * Math.sin(Math.PI * t) * 4
    const y = tip.y + (raised.y - tip.y) * t - Math.sin(Math.PI * t) * 7
    const end = .45 * (1 - t)
    line(x, y, x + (hand.x - x) * end, y + (hand.y - y) * end, '#ff85294a', 2)
    line(x, y, x + (hand.x - x) * end * .35, y + (hand.y - y) * end * .35, '#ffde5c', 2)
    line(x, y, x + (hand.x - x) * end * .13, y + (hand.y - y) * end * .13, '#fffeed', 1)
  }
}
