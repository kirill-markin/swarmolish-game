import type { MaterialRecipe } from '../content/materials.ts'
import { closeScale } from './unit-sheet.ts'
import type { SiteRecipe } from '../content/building-art.ts'
import type { Race } from '../content/races.ts'
import { breakTop, crack, paintDamage, scatter, type DamageTile } from './damage.ts'
import { gold, ink, light, type Brush } from './masonry.ts'
import {
  arrival, meterTile, siteDamageX, type OutpostRecipe,
} from './sheet.ts'

// Chimney tops, relative to the ground point.
export const chimneys: Record<Race, Partial<Record<SiteRecipe | 'keep', readonly (readonly [number, number])[]>>> = {
  humans: {
    hut: [[7, -59]], house: [[15, -57]], manor: [[27, -77]], inn: [[11, -51]],
    bakery: [[12, -50]], smithy: [[12, -48]], lodge: [[16, -39]],
  },
  demons: { house: [[16, -54]], bakery: [[12, -50]], smithy: [[11, -53]], lodge: [[9, -46]] },
}

// Knock out part of the roofline, following the silhouette of the building.
function cave(tile: DamageTile, from: number, to: number, depth: number) {
  const { width, height } = tile.canvas
  const { data } = tile.ctx.getImageData(0, 0, width, height)
  const heights: number[] = []
  let start = from
  for (let x = from; x < to; x += 5) {
    let top = 0
    while (top < height && !data[(top * width + (x + 2) * closeScale) * 4 + 3]) top++
    const taper = Math.min(1, (x - from + 2) / 10, (to - x) / 10)
    const bite = top / closeScale + taper * (depth + (x * 7) % 9)
    if (bite < 103) heights.push(bite)
    else {
      if (heights.length) breakTop(tile, start, heights)
      start = x + 5
      heights.length = 0
    }
  }
  if (heights.length) breakTop(tile, start, heights)
}

export function paintOutpost(brush: Brush, race: Race, kind: OutpostRecipe, intact: OffscreenCanvas, material: MaterialRecipe) {
  const { ctx } = brush
  const eye = race === 'demons' && kind === 'watchtower'
  ctx.drawImage(intact, 0, 0, 144, 152)
  return paintDamage(ctx, intact, siteDamageX, 0, material, [
    tile => {
      crack(tile, 60, 92, 1)
      scatter(tile, 61, 126)
    },
    tile => {
      // The beam still leaves the pupil after both horns break.
      if (eye) breakTop(tile, 76, [14, 18, 24, 27, 30, 30])
      else cave(tile, 76, 104, 7)
      crack(tile, 84, 96, -1)
      scatter(tile, 90, 124)
    },
    tile => {
      if (eye) breakTop(tile, 40, [31, 30, 29, 24, 19, 15])
      else {
        cave(tile, 20, 84, 13)
        cave(tile, 80, 110, 8)
      }
      crack(tile, 70, 98, 1)
    },
  ])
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
