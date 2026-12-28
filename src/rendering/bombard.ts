import type { MaterialRecipe as Material } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import { hellworks } from './hellworks.ts'
import { bombard } from '../content/bombard.ts'
import { projection } from '../world.ts'
import { arrowSize, arrowY } from './archer.ts'
import { breakTop, crack, paintDamage, paintTowerCollapse, stones, towerFrames } from './damage.ts'
import { battlement, gold, ink, light, roundTower, type Brush } from './masonry.ts'
import { pixels } from './pixels.ts'

export const towerY = arrowY + arrowSize
export const shellX = towerFrames * 144
export const reach = { u: shellX + 24, size: 2 * bombard.range + 6 }

function mortar({ box, oval }: Brush) {
  oval(0, -42, 16, 9, ink)
  oval(0, -43, 14, 7, '#ac6338')
  oval(0, -44, 13, 7, '#ffb733')
  for (let i = -12; i <= 12; i++) {
    const bottom = -45 + Math.round(0.55 * Math.sqrt(144 - i * i))
    const bronze = i < -9 ? '#ce7634' : i < -6 ? '#ffe173' : i < -2 ? '#f59929' : i < 6 ? '#ab5128' : '#653044'
    box(i, -60, 1, bottom + 63, ink)
    box(i, -60, 1, bottom + 61, bronze)
    box(i, bottom - 4, 1, 2, '#59293c')
    box(i, bottom - 2, 1, 1, gold)
  }
  oval(0, -57, 16, 10, ink)
  oval(0, -58, 15, 9, '#a34d28')
  oval(0, -60, 16, 10, ink)
  oval(0, -60, 14, 8, gold)
  oval(-1, -61, 12, 7, light)
  oval(0, -60, 11, 6, '#773539')
  oval(0, -59, 10, 5, ink)
  oval(0, -57, 7, 2, '#cf3025')
  oval(-1, -57, 4, 1, '#ff9226')
}

function bombardTower(material: Material) {
  const tile = pixels(144, 152)
  const { ctx, oval, box } = tile
  ctx.translate(72, 115)
  roundTower(tile, 0, -41, 18, 40, material)
  for (let x = -7; x <= 7; x++) {
    const top = -29 + Math.round(x / 6)
    box(x, top, 1, 31 - Math.abs(x), ink)
    if (Math.abs(x) < 7) box(x, top, 1, 29 - Math.abs(x), x < 3 ? '#e33539' : '#952436')
    box(x, top + 2, 1, 2, gold)
  }
  oval(0, -14, 4, 4, gold)
  oval(0, -14, 2, 2, ink)
  for (const x of [-13, 13]) {
    box(x - 2, -26, 5, 12, ink)
    box(x - 1, -25, 2, 9, '#6d4650')
    box(x - 2, -15, 5, 1, '#fed998')
  }
  oval(0, -38, 25, 14, ink)
  oval(0, -40, 24, 13, '#97717a')
  oval(0, -42, 25, 14, ink)
  oval(0, -42, 23, 12, light)
  oval(0, -42, 19, 10, '#634659')
  oval(0, -41, 17, 8, '#392c46')
  for (const x of [-20, 20]) battlement(tile, x - 4, -54, 9, 6, 8)
  mortar(tile)
  for (const x of [-21, -13, 13, 21]) battlement(tile, x - 4, Math.abs(x) === 21 ? -45 : -39, 9, 5, 7)
  battlement(tile, -5, -36, 11, 5, 7)
  return tile.canvas
}

function brokenMortar({ oval, box }: Brush) {
  oval(3, 0, 10, 6, ink)
  oval(3, -1, 9, 4, '#af5a32')
  oval(3, -2, 8, 4, gold)
  oval(3, -2, 6, 3, ink)
  box(-6, 2, 6, 4, '#846679')
  box(-6, 2, 5, 1, light)
}

export function paintBombard(brush: Brush, u: number, v: number, damageX: number, race: Race, material: Material) {
  const { ctx } = brush
  const building = bombardTower(material)
  const tower = race === 'demons' ? hellworks('bombard', building, material) : building
  const stone = material === 'wood' ? ['#936041', '#c68b51', '#ad7047']
    : material === 'brick' ? ['#b75951', '#c36649', '#a65359'] : ['#b49284', '#e3c69d', '#cfad8f', '#edd2a6']
  ctx.drawImage(tower, u, v)
  const damaged = paintDamage(ctx, tower, u + damageX, v, [
    copy => {
      crack(copy, 58, 83, 1)
      stones(copy, 62, 124)
    },
    copy => {
      copy.ctx.clearRect(45, 0, 6, 88)
      breakTop(copy, 51, [82])
      crack(copy, 84, 94, -1)
      stones(copy, 86, 126)
    },
    copy => {
      // The mortar still fires. Lower it into the shattered parapet as a whole.
      copy.ctx.clearRect(28, 0, 88, 78)
      breakTop(copy, 51, [89, 84, 80, 83, 86, 82, 85, 89])
      copy.ctx.save()
      copy.ctx.translate(72, 124)
      mortar(copy)
      copy.ctx.restore()
      crack(copy, 69, 86, 1)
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
