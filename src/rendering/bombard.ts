import { closeScale } from './unit-sheet.ts'
import { bombard } from '../content/bombard.ts'
import { projection } from '../world.ts'
import { arrowSize, arrowY } from './archer.ts'
import { chip, crack, paintDamage, stones, towerFrames } from './damage.ts'
import { ink, type Brush } from './masonry.ts'

export const towerY = arrowY + arrowSize
export const shellX = towerFrames * 144
export const reach = { u: shellX + 24, size: 2 * bombard.range + 6 }

// Only chip the parapet below the overhanging muzzle.
function breach({ ctx, box }: Brush, edge: number, top: number, widths: number[]) {
  for (let i = 0; i < widths.length * 2 * closeScale; i++) {
    const y = top * closeScale + i, j = Math.floor(i / (2 * closeScale))
    const width = widths[j], next = widths[Math.min(j + 1, widths.length - 1)]
    const dx = width * closeScale + Math.round((next - width) * (i % (2 * closeScale)) / 2)
    ctx.clearRect(edge * closeScale, y, dx, 1)
    box(edge * closeScale + dx + (width < 0 ? -6 : 0), y, 6, 1, ink)
  }
}

export function paintBombard(brush: Brush, u: number, v: number, damageX: number, tower: OffscreenCanvas) {
  const { ctx } = brush
  ctx.drawImage(tower, u, v, 144, 152)
  return paintDamage(ctx, tower, u + damageX, v, [
    copy => {
      crack(copy, 58, 83, 1)
      stones(copy, 62, 124)
    },
    copy => {
      breach(copy, 46, 75, [7, 9, 10, 12, 9, 7, 5])
      crack(copy, 84, 94, -1)
      stones(copy, 86, 126)
    },
    copy => {
      breach(copy, 98, 74, [-6, -7, -8, -9, -11, -9, -7, -6])
      // Sink the original barrel and its mount together into the broken wall.
      const mount = copy.ctx.getImageData(0, 0, tower.width, 93 * closeScale)
      copy.ctx.clearRect(0, 0, tower.width, 93 * closeScale)
      copy.ctx.putImageData(mount, 0, 10 * closeScale)
      chip(copy, 91, 102)
      crack(copy, 69, 96, 1)
    },
  ])
}

export function paintRange({ ctx }: Brush) {
  ctx.save()
  ctx.translate(reach.u + reach.size / 2, towerY + reach.size / 2)
  ctx.setLineDash([6, 6])
  ctx.beginPath()
  ctx.ellipse(0, 0, bombard.range, bombard.range * projection, 0, 0, Math.PI * 2)
  ctx.lineWidth = 4
  ctx.strokeStyle = '#42213766'
  ctx.stroke()
  ctx.lineWidth = 2
  ctx.strokeStyle = '#ff7755de'
  ctx.stroke()
  ctx.restore()
}
