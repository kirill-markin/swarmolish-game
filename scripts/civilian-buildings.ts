import { civilianSites, type CivilianSite } from '../src/content/building-art.ts'
import type { Race } from '../src/content/races.ts'
import {
  arch, barrel, chimney, corner, crate, door, face, gabled, longhouse, pane, pennant, planks, roofs,
  shingles, siteTile, thatch, timbered, type Hall,
} from '../src/rendering/architecture.ts'
import { crack, paintDamage, paintTowerCollapse, stones } from '../src/rendering/damage.ts'
import { gold, ink, light, type Brush } from '../src/rendering/masonry.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { siteFrames, siteDamageX, siteFrameWidth, siteHeight } from '../src/rendering/sheet.ts'

function building(kind: CivilianSite, race: Race) {
  const b = siteTile()
  const { box, line, oval } = b
  const ash = race === 'demons'
  const trim = ash ? '#ff962c' : '#f0b765'
  const roofsByTrade = {
    market: roofs.green, inn: roofs.red, chapel: roofs.violet, smithy: roofs.slate,
    bakery: roofs.red, granary: roofs.brown, lodge: roofs.green, cottage: roofs.brown,
  }
  const roof = ash ? kind === 'chapel' || kind === 'inn' ? roofs.violet : kind === 'smithy' || kind === 'lodge' ? roofs.slate : roofs.red
    : roofsByTrade[kind]
  const wide = kind === 'market' || kind === 'granary' || kind === 'lodge'
  const tall = kind === 'chapel' || kind === 'inn'
  const width = wide ? 36 : 24, depth = wide ? 12 : 16
  const height = tall ? 28 : kind === 'market' ? 14 : 19
  const { x, y } = corner(width, depth)
  const hall: Hall = {
    x, y, width, depth, height, rise: tall ? 14 : 10, eave: 2, trim,
    front: kind === 'granary' ? planks('lit') : timbered('lit', 12, 14, ash ? ['#9b4c43', '#6c3540'] : ['#ffe2a2', '#d79564']),
    side: timbered('shaded', 8, 14, ash ? ['#612c3e', '#482436'] : ['#aa6551', '#844445']),
    roof: kind === 'cottage' || kind === 'granary' ? [thatch('lit'), thatch('shaded')]
      : [shingles(roof, 'lit'), shingles(roof, 'shaded')],
  }
  if (wide || kind === 'cottage' || kind === 'bakery') longhouse(b, hall)
  else gabled(b, hall)
  const mx = x + width / 2, my = y + width / 12
  const entry = kind === 'granary' ? 18 : 10
  door(b, mx - entry / 2, my, entry, 15, ash ? '#a33633' : '#a06838', '#563241')
  if (kind !== 'granary') pane(b, x + width - 6, y - 9, 4, 6)
  if (tall) pane(b, mx - 3, my - 25, 6, 8)
  if (ash) {
    for (const end of [x, x + width]) {
      const row = y - height + (end === x ? 0 : width / 6)
      const dx = end === x ? -4 : 4
      line(end, row, end + dx, row - 6, ink, 5)
      line(end, row, end + dx, row - 6, trim, 3)
      line(end + dx, row - 6, end + dx, row - 11, light, 1)
    }
  }
  if (kind === 'market') {
    for (const post of [-28, 8]) box(post, -8, 3, 21, ink)
    face(b, x, y - 14, [38, 6], [-7, 9], (a, r) => {
      if (r === 8) return ink
      return Math.floor(a / 5) % 2 ? light : ash ? '#f65b30' : '#237f97'
    })
    for (let i = 0; i < 3; i++) {
      const left = -26 + i * 12
      crate(b, left, 10 + i * 2, 9)
      for (let j = 0; j < 3; j++) oval(left + 2 + j * 3, 1 + i * 2, 2, 2, [gold, '#d93d3b', '#a8ce65'][i])
    }
  } else if (kind === 'granary') {
    for (const sign of [-1, 1]) line(mx - 7, my - 7 + sign * 5, mx + 7, my - 7 - sign * 5, trim, 2)
    crate(b, 9, 8, 10)
    crate(b, 18, 5, 8)
    barrel(b, -22, 8)
  } else if (kind === 'smithy' || kind === 'bakery') {
    chimney(b, 6, -23, 19)
    arch(b, -23, 9, 13, 14, trim, ink)
    oval(-17, 5, 4, 3, '#e64023')
    oval(-17, 6, 3, 2, gold)
    if (kind === 'smithy') {
      box(9, -1, 9, 10, ink)
      box(5, -4, 17, 5, '#43415b')
      box(5, -4, 16, 2, '#c5dafa')
    } else {
      crate(b, 6, 10, 11)
      for (let i = 0; i < 3; i++) oval(8 + i * 4, -2, 2, 3, gold)
    }
  } else if (kind === 'chapel') {
    box(-10, -43, 5, 11, ink)
    box(-9, -42, 3, 9, gold)
    oval(-8, -43, 5, 5, ink)
    oval(-8, -43, 3, 3, ash ? '#ff5726' : gold)
    box(-9, -45, 2, 3, light)
    for (const p of [-21, 6]) {
      box(p, 0, 4, 10, ink)
      oval(p + 2, -2, 3, 4, trim)
      oval(p + 2, -2, 1, 3, light)
    }
  } else if (kind === 'inn') {
    pennant(b, -6, -31, 20, roof[1], trim)
    line(-18, -16, -29, -18, ink, 3)
    barrel(b, -26, -5)
    barrel(b, 9, 7)
  } else if (kind === 'lodge') {
    chimney(b, 5, -22, 13)
    pane(b, -21, -11, 6, 7)
    barrel(b, 18, 4)
  } else {
    crate(b, -22, 9, 7)
    oval(12, 5, 7, 4, ash ? '#963349' : '#417c4d')
    for (const i of [9, 12, 15]) oval(i, 3 + i % 2, 1, 1, gold)
  }
  return b.canvas
}

export function paintCivilianBuildings({ ctx }: Brush, race: Race) {
  for (const kind of civilianSites) {
    const { u, v, w, h, top } = siteFrames(kind, 'wood')
    const strip = pixels(9 * siteFrameWidth, siteHeight)
    const source = building(kind, race)
    strip.ctx.drawImage(source, 0, 0)
    const damage = paintDamage(strip.ctx, source, siteDamageX, 0, [
      tile => crack(tile, 67, 93, -1),
      tile => { crack(tile, 78, 89, 1); stones(tile, 70, 120) },
      tile => { tile.ctx.clearRect(60, 55, 11, 36); crack(tile, 65, 89, 1) },
    ])
    paintTowerCollapse(strip, damage, 0, ['#ab6a47', '#d99b41', '#643742', '#835368'], .95)
    for (let i = 0; i < 9; i++) {
      ctx.drawImage(strip.canvas, i * siteFrameWidth + 72 - w / 2, 115 - top, w, h, u + i * w, v, w, h)
    }
  }
}
