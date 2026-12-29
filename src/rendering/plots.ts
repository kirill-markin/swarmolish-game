import type { Race } from '../content/races.ts'
import type { Plot } from '../terrain.ts'
import { projection, type View } from '../world.ts'
import type { pixels, random } from './pixels.ts'

export function paintPlots(
  { box, line, oval }: ReturnType<typeof pixels>, { cx, cy }: View, plots: readonly Plot[], race: Race, roll: ReturnType<typeof random>,
): void {
  const ash = race === 'demons'
  for (const plot of plots) {
    const x = Math.round(cx + plot.x), y = Math.round(cy + plot.y * projection)
    // Keep both the raised bank and the grain heads within the reserved footprint.
    const half = Math.floor(Math.min(plot.width / 4, (plot.height * projection - 4) / 2))
    const side = roll(2) ? 1 : -1
    const ripe = roll(3) !== 0
    for (let row = -half; row <= half; row++) {
      const w = Math.max(1, 2 * (half - Math.abs(row)))
      box(x - w, y + row + 2, 2 * w, 2, ash ? '#502f3b' : '#69412f')
      box(x - w, y + row + 1, 2 * w, 1, ash ? '#784347' : '#995f36')
    }
    for (let i = 3; i < 2 * half; i += 5) {
      const a = x + side * (i - 2 * half), b = y + 1 + Math.floor(i / 2)
      line(a, b, a + side * 2 * half, b - half, ash ? '#492f3b' : '#623d32', 2)
      for (let j = 2; j < 2 * half - 1; j += 3 + roll(2)) {
        const px = a + side * j, py = b - Math.floor(j / 2)
        if (ash) {
          oval(px, py, 2, 1, '#432b3a')
          box(px - 1, py - 1, 2, 1, roll(3) ? '#c75736' : '#ffae45')
        } else {
          line(px, py, px + 1, py - 2, ripe ? '#c48a39' : '#7b993a', 1)
          box(px, py - 3, 2, 2, ripe ? roll(3) ? '#f6c653' : '#ffe792' : '#cdd95c')
        }
      }
    }
  }
}
