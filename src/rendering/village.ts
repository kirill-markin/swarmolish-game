import { projection } from '../world.ts'
import type { Brush } from './masonry.ts'
import { sailTiles } from './sheet.ts'
import { closeScale } from './unit-sheet.ts'

const rim = '#311e22'

function sailColor(radius: number, across: number) {
  if (radius < 0 || radius > 35) return
  const side = Math.abs(across)
  const edge = Math.min(1 + radius * .52, 4 + radius * .19) - side
  if (edge < 0) return
  if (edge < .75 || radius > 34.2) return rim
  if (radius > 32 && edge < 2.2) return '#f4c274'
  if (radius < 6 || radius > 32.8 || edge < 2.1) return across < 0 ? '#bd7f46' : '#794126'
  if (radius < 7 || edge < 2.6) return '#8d5734'
  if (radius % 8 < .45 || side < .35) return '#d9ae80'
  if (radius >= 16 && radius < 21 && across > .35) return '#e8c39a'
  return edge < 4 ? '#ebcfab' : '#ffebcf'
}

// Invert the 30° camera on a vertical plane facing the mill door.
export function paintSails({ box, oval }: Brush, frame: number) {
  const vertical = Math.sqrt(1 - projection ** 2)
  const half = sailTiles.size * closeScale / 2
  for (let arm = 0; arm < 4; arm++) {
    const angle = (arm + frame / sailTiles.frames) * Math.PI / 2 + Math.PI / 4
    const dx = Math.cos(angle), dy = Math.sin(angle)
    for (let y = -half; y < half; y++) {
      for (let x = -half; x < half; x++) {
        const a = x / (Math.SQRT1_2 * closeScale), b = (y - x * projection) / (vertical * closeScale)
        const color = sailColor(a * dx + b * dy, b * dx - a * dy)
        if (color) box(x, y, 1, 1, color)
      }
    }
  }
  oval(0, 0, 5 * closeScale, 5 * closeScale, rim)
  oval(0, 0, 4 * closeScale, 4 * closeScale, '#894523')
  oval(-2, -2, 3.5 * closeScale, 3.5 * closeScale, '#d58a45')
  oval(-5, -6, 2 * closeScale, 1.5 * closeScale, '#f4c274')
  oval(0, 0, closeScale, closeScale, '#814227')
  oval(-1, -2, 2, 2, '#fff3ce')
}
