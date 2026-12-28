import type { Race } from '../content/races.ts'
import type { Plot } from '../terrain.ts'
import { projection, type View } from '../world.ts'
import type { pixels, random } from './pixels.ts'

export function paintPlots(
  { box, line, oval }: ReturnType<typeof pixels>, { cx, cy }: View, plots: readonly Plot[], race: Race, roll: ReturnType<typeof random>,
): void {
  for (const plot of plots) {
    const { width } = plot
    const height = Math.round(plot.height * projection)
    const x = Math.round(cx + plot.x - width / 2), y = Math.round(cy + plot.y * projection - height / 2)
    if (race === 'demons') {
      box(x + 2, y, width - 4, height, '#6d424a')
      box(x, y + 3, width, height - 6, '#6d424a')
      for (let row = y + 4; row < y + height - 2; row += 6) {
        for (let col = x + 5 + roll(3); col < x + width - 3; col += 6 + roll(3)) {
          const size = 2 + roll(2), dy = roll(2)
          oval(col, row + dy, size, 2, '#4d323c')
          box(col - size + 1, row + dy - 1, size, 1, '#a45b48')
          if (roll(4)) box(col, row + dy, 1 + roll(2), 1, roll(3) ? '#ef7e47' : '#ffc45c')
        }
      }
      continue
    }
    box(x + 2, y, width - 4, height, '#87603d')
    box(x, y + 2, width, height - 4, '#87603d')
    box(x + 3, y, width - 6, 1, '#a5844e')
    box(x + 2, y + height - 1, width - 4, 1, '#61472e')
    for (let row = y + 4; row < y + height - 2; row += 4) {
      box(x + 3, row, width - 6, 1, '#61472e')
      box(x + 4, row - 1, width - 8, 1, '#a5844e')
      for (let col = x + 5 + roll(3); col < x + width - 5; col += 4 + roll(3)) {
        const step = roll(2) ? 1 : -1
        line(col, row - 1, col + step, row - 3, '#a5b84b', 1)
        if (roll(4)) box(col + step, row - 3, 1 + roll(2), 1, '#efce6a')
      }
    }
  }
}
