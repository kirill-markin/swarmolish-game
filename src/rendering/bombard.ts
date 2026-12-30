import { closeScale } from './unit-sheet.ts'
import type { MaterialRecipe as Material } from '../content/materials.ts'
import { bombard } from '../content/bombard.ts'
import { projection } from '../world.ts'
import { arrowSize, arrowY } from './archer.ts'
import { chip, crack, paintDamage, paintTowerCollapse, stones, towerFrames } from './damage.ts'
import { gold, ink, light, type Brush } from './masonry.ts'

export const towerY = arrowY + arrowSize
export const shellX = towerFrames * 144
export const reach = { u: shellX + 24, size: 2 * bombard.range + 6 }

// Only chip the parapet below the overhanging muzzle.
function breach({ ctx, box }: Brush, edge: number, top: number, widths: number[]) {
  for (const [i, width] of widths.entries()) {
    const y = top + i * 2
    ctx.clearRect(edge, y, width, 2)
    box(edge + width + (width < 0 ? -2 : 0), y, 2, 2, ink)
  }
}

function brokenMortar({ oval, box }: Brush) {
  oval(3, 0, 10, 6, ink)
  oval(3, -1, 9, 4, '#af5a32')
  oval(3, -2, 8, 4, gold)
  oval(3, -2, 6, 3, ink)
  box(-6, 2, 6, 4, '#846679')
  box(-6, 2, 5, 1, light)
}

export function paintBombard(brush: Brush, u: number, v: number, damageX: number, tower: OffscreenCanvas, material: Material) {
  const { ctx } = brush
  const stone = material === 'wood' ? ['#936041', '#c68b51', '#ad7047']
    : material === 'stone' ? ['#757e95', '#bec6d0', '#4b536b'] : ['#b49284', '#e3c69d', '#cfad8f', '#edd2a6']
  ctx.drawImage(tower, u, v, 144, 152)
  const damaged = paintDamage(ctx, tower, u + damageX, v, [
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
      copy.ctx.clearRect(0, 0, 144, 93)
      copy.ctx.putImageData(mount, 0, 10 * closeScale)
      chip(copy, 91, 102)
      crack(copy, 69, 96, 1)
    },
  ])
  ctx.save()
  ctx.translate(u, 0)
  paintTowerCollapse(brush, damaged, v, stone, 1, brokenMortar)
  ctx.restore()
}

export function paintBombardEffects({ ctx, oval }: Brush) {

  oval(shellX + 10, towerY + 10, 9, 9, '#ff6a2288')
  oval(shellX + 10, towerY + 10, 6, 6, ink)
  oval(shellX + 10, towerY + 10, 5, 5, '#ff5420')
  oval(shellX + 9, towerY + 9, 3, 3, '#fff492')
  ctx.save()
  ctx.translate(reach.u + reach.size / 2, towerY + reach.size / 2)
  ctx.setLineDash([6, 6])
  for (const r of [bombard.minRange, bombard.range]) {
    ctx.beginPath()
    ctx.ellipse(0, 0, r, r * projection, 0, 0, Math.PI * 2)
    ctx.lineWidth = 4
    ctx.strokeStyle = '#42213766'
    ctx.stroke()
    ctx.lineWidth = 2
    ctx.strokeStyle = r === bombard.range ? '#ff7755de' : '#fffbea'
    ctx.stroke()
  }
  ctx.restore()
}
