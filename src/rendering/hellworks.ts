import type { MaterialRecipe as Material } from '../content/materials.ts'
import type { SiteRecipe } from '../content/building-art.ts'
import { site, siteTile } from './architecture.ts'
import { horn } from './crests.ts'
import { gold, ink, light, type Brush } from './masonry.ts'

// Replace sandstone and timber with basalt. Preserve lamps and the green hospital markings.
export function basalt(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number, material: Material) {
  const block = ctx.getImageData(x, y, w, h)
  const data = block.data
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const r = data[i], g = data[i + 1], b = data[i + 2]
    if (g > r + 18 && g > b || r > 230 && g > 115 && b < 80) continue
    if (b > r + 26 || r > g * 1.65 && r > 125) {
      data[i] = Math.min(255, Math.max(r, b) * 1.16)
      data[i + 1] = g * .42
      data[i + 2] = 33 + b * .15
    } else {
      const value = (r + 2 * g + b) / 4
      if (material === 'wood') {
        data[i] = value * .64
        data[i + 1] = value * .40
        data[i + 2] = value * .38 + 18
        continue
      }
      if (material === 'brick') {
        data[i] = value * .78
        data[i + 1] = value * .33
        data[i + 2] = value * .40 + 16
        continue
      }
      data[i] = value * .56 + Math.max(0, value - 200) * 1.6
      data[i + 1] = value * .39 + Math.max(0, value - 200) * .75
      data[i + 2] = value * .52 + 13
    }
  }
  ctx.putImageData(block, x, y)
}

function eye({ box, oval }: Brush, x: number, y: number, r: number) {
  oval(x, y, r + 2, r, ink)
  for (let i = -r; i <= r; i++) {
    const h = Math.round((r - Math.abs(i)) * .7)
    box(x + i, y - h, 1, 2 * h + 1, '#ff4220')
    box(x + i, y - h / 2, 1, h + 1, gold)
  }
  oval(x, y, 1, Math.round(r * .55), ink)
  box(x - 2, y - 2, 2, 2, light)
}

function furnace({ box, oval }: Brush, x: number, y: number, r: number) {
  oval(x, y - r, r + 2, r + 2, ink)
  box(x - r - 2, y - r, 2 * r + 5, r + 2, ink)
  for (let i = 1 - r; i < r; i++) {
    const h = Math.round(r + Math.sqrt(r * r - i * i))
    box(x + i, y - h, 1, h, '#cb1935')
    box(x + i, y - h + 3, 1, h - 3, '#ff7326')
    box(x + i, y - r + Math.abs(i), 1, r - Math.abs(i), '#ffef83')
    if (i % 4 === 0) box(x + i, y - h, 1, h - 2, ink)
  }
}

// Add the silhouette before cutting the damage frames so broken roofs lose their horns too.
export function hellworks(kind: SiteRecipe | 'keep', source: OffscreenCanvas, material: Material) {
  const tile = siteTile()
  const { ctx, box, line, oval } = tile
  ctx.drawImage(source, -site.x, -site.y)
  basalt(ctx, 0, 0, site.width, site.height, material)
  function horns(x: number, y: number, spread: number, height: number) {
    for (const side of [1, -1]) horn(tile, x + spread * side, y - side * 4, side, side * .14, height + (side < 0 ? 0 : -4))
  }
  switch (kind) {
    case 'hut':
      horns(-6, -23, 18, 19)
      furnace(tile, -16, 8, 8)
      break
    case 'house':
      horns(-10, -21, 12, 14)
      eye(tile, -10, -21, 6)
      break
    case 'manor':
      horns(-7, -39, 28, 29)
      horns(-10, -19, 10, 15)
      furnace(tile, -10, 18, 9)
      break
    case 'abbey':
      ctx.clearRect(-29, -106, 11, 19)
      eye(tile, -24, -89, 5)
      horns(-24, -64, 12, 25)
      eye(tile, 3, -24, 10)
      for (const x of [30, 41]) furnace(tile, x, 20 - x, 4)
      break
    case 'keep':
      horns(2, -68, 29, 42)
      horns(-10, -25, 16, 23)
      eye(tile, 1, -69, 14)
      furnace(tile, -10, 11, 12)
      break
    case 'watchtower':
      horns(0, -72, 17, 26)
      eye(tile, 0, -76, 11)
      break
    case 'bombard':
      horns(0, -42, 21, 27)
      oval(0, -59, 10, 5, '#ff4326')
      oval(-1, -58, 7, 3, gold)
      oval(-1, -58, 4, 2, light)
      break
    case 'barracks':
      horns(-11, -16, 14, 26)
      furnace(tile, -11, 16, 11)
      eye(tile, -11, -16, 7)
      break
    case 'hospital':
      horns(-18, -23, 13, 23)
      for (const x of [-27, -15]) {
        oval(x, -6, 3, 4, '#47f1bf')
        line(x, -6, x + 2, -12, '#aaffca', 1)
      }
      break
    case 'workshop':
      horns(-8, -27, 21, 20)
      furnace(tile, -24, 9, 8)
      break
    case 'arsenal':
      for (const x of [-32, -21, 1, 12]) horn(tile, x, -31, Math.sign(x + 10), 0, 18)
      for (const s of [-1, 1]) {
        line(-13, -7, -13 + s * 6, -2, gold, 2)
        box(-13 + s * 6, -2, 2, 4, '#ff5125')
      }
      break
  }
  return tile.canvas
}
