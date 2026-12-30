import { projection } from '../world.ts'
import { gold, ink, light, type Brush } from './masonry.ts'
import { sailTiles } from './sheet.ts'
import { closeScale } from './unit-sheet.ts'

// Inverse-project each texel onto the canvas and spar of the rotating sail.
export function paintSails({ box, oval }: Brush, frame: number) {
  const acrossScale = projection / Math.hypot(projection, .5)
  const half = sailTiles.size * closeScale / 2
  for (let arm = 0; arm < 4; arm++) {
    const angle = (arm + frame / sailTiles.frames) * Math.PI / 2 + .3
    const dx = Math.cos(angle), dy = Math.sin(angle)
    for (let y = -half; y < half; y++) {
      for (let x = -half; x < half; x++) {
        const a = x / (acrossScale * closeScale), b = (y - x / 2) / closeScale
        const r = a * dx + b * dy, side = b * dx - a * dy
        if (r < 0 || r > 35) continue
        const width = 6 + r / 7
        if (Math.abs(side) <= 2.2) {
          const color = r > 34 || Math.abs(side) > 1.3 ? ink : side < -.5 ? '#f5bc71' : '#9a5032'
          box(x, y, 1, 1, color)
        } else if (r >= 8 && r <= 33 && side > 0 && side < width) {
          const seam = r < 9 || r > 32 || side > width - 1
          box(x, y, 1, 1, seam ? ink : r % 8 < .6 ? '#deb181' : side < 4 ? '#f1c89d' : '#fff1d2')
        }
      }
    }
  }
  oval(0, 0, 5 * closeScale, 5 * closeScale, ink)
  oval(0, 0, 4 * closeScale, 4 * closeScale, '#aa5724')
  oval(-2, -3, 3 * closeScale, 3 * closeScale, gold)
  oval(-5, -6, closeScale, closeScale, light)
}
