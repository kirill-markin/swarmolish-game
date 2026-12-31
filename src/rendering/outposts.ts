import { closeScale } from './unit-sheet.ts'
import type { SiteRecipe } from '../content/building-art.ts'
import type { MaterialRecipe as Material } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import { breakTop, crack, paintDamage, paintTowerCollapse, stones } from './damage.ts'
import { gold, ink, light, type Brush } from './masonry.ts'
import {
  arrival, meterTile, siteDamageX, type OutpostRecipe,
} from './sheet.ts'

const rubble: Record<OutpostRecipe, readonly string[]> = {
  hut: ['#d6a066', '#efbd55', '#a8683f', '#8a5537'],
  house: ['#ffe9bd', '#e4483c', '#a8683f', '#b52e3a'],
  mill: ['#fff0ca', '#a8643c', '#e2bd92', '#a38283'],
  manor: ['#efd09c', '#6f8fbb', '#a8683f', '#dcb58c'],
  abbey: ['#efd09c', '#8560cf', '#dcb58c', '#a08180'],
  watchtower: ['#e3c69d', '#e4483c', '#c98445', '#b49284'],
  barracks: ['#e4483c', '#c98445', '#dcb58c', '#892338'],
  hospital: ['#fffaf0', '#2fae83', '#a8683f', '#bcb0b6'],
  workshop: ['#a8643c', '#c98445', '#8a4d30', '#e8a662'],
  stables: ['#b88d5a', '#7da99d', '#a8683f', '#865b47'],
  aviary: ['#c5a176', '#6fa09e', '#e4cb93', '#547097'],
  menagerie: ['#9e7d72', '#ac6a43', '#c99a60', '#543b4b'],
}
// Chimney tops, relative to the ground point.
export const chimneys: Record<Race, Partial<Record<SiteRecipe, readonly (readonly [number, number])[]>>> = {
  humans: { hut: [[6, -57]], house: [[14, -52]], manor: [[26, -76]] },
  demons: { hut: [[2, -54]], house: [[16, -54]] },
}

// Knock out part of the roofline, following the silhouette of the building.
function cave(tile: Brush, from: number, to: number, depth: number) {
  const { width, height } = tile.canvas
  const { data } = tile.ctx.getImageData(0, 0, width, height)
  const heights: number[] = []
  let start = from
  for (let x = from; x < to; x += 5) {
    let top = 0
    while (top < height && !data[(top * width + (x + 2) * closeScale) * 4 + 3]) top++
    const bite = top / closeScale + depth + (x * 7) % 9
    if (bite < 103) heights.push(bite)
    else {
      if (heights.length) breakTop(tile, start, heights)
      start = x + 5
      heights.length = 0
    }
  }
  if (heights.length) breakTop(tile, start, heights)
}

export function paintOutpost(brush: Brush, race: Race, kind: OutpostRecipe, material: Material, intact: OffscreenCanvas) {
  const { ctx } = brush
  const eye = race === 'demons' && kind === 'watchtower'
  const wide = kind === 'manor' || kind === 'abbey' || kind === 'menagerie' ? 1.5 : kind === 'watchtower' || kind === 'mill' ? 1 : 1.25
  ctx.drawImage(intact, 0, 0, 144, 152)
  const damaged = paintDamage(ctx, intact, siteDamageX, 0, [
    tile => {
      crack(tile, 60, 92, 1)
      stones(tile, 61, 126)
    },
    tile => {
      // The beam still leaves the pupil after both horns break.
      if (eye) breakTop(tile, 76, [14, 18, 24, 27, 30, 30])
      else cave(tile, 76, 104, 7)
      crack(tile, 84, 96, -1)
      stones(tile, 90, 124)
    },
    tile => {
      if (eye) breakTop(tile, 40, [31, 30, 29, 24, 19, 15])
      else {
        cave(tile, 36, 76, 13)
        cave(tile, 82, 94, 6)
      }
      crack(tile, 70, 98, 1)
    },
  ])
  const scraps = material === 'wood' ? ['#a76847', '#d3a264', '#834944', '#734035']
    : race === 'demons' ? ['#442640', '#d23727', '#93546a', '#56384c'] : rubble[kind]
  paintTowerCollapse(brush, damaged, 0, scraps, wide, kind)
}

export function paintOutpostEffects(brush: Brush) {
  const { ctx } = brush
  brush.box(meterTile.u, meterTile.v, meterTile.width + 2, 6, ink)
  brush.box(meterTile.u + 1, meterTile.v + 1, meterTile.width, 4, '#593444')
  brush.box(meterTile.u, meterTile.v + 7, meterTile.width, 4, '#ffb347')
  brush.box(meterTile.u, meterTile.v + 7, meterTile.width, 1, light)

  for (let frame = 0; frame < arrival.frames; frame++) {
    ctx.save()
    ctx.translate(arrival.u + (frame + .5) * arrival.size, arrival.v + 64)
    ctx.globalAlpha = 1 - frame / arrival.frames
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const x = side * (8 + 4 * i + frame * 2)
        const y = 4 - frame * (4 + i % 3)
        const h = 7 + (i * 13) % 21
        brush.box(x - 2, y - h, 5, h, '#ff5b2388')
        brush.box(x - 1, y - h, 3, h - 2, gold)
        brush.box(x, y - h, 1, h - 3, light)
        brush.box(x - 2, y - h - 4, 5, 2, light)
        brush.box(x - 1, y - h - 6, 3, 6, light)
      }
    }
    ctx.restore()
  }
}
