import type { Location } from '../generation/campaign.ts'
import { arch, face, gabled, masonry, outlined, planks, roofs, shingles, thatch, type Roofing } from './architecture.ts'
import { gold, ink, light, type Brush } from './masonry.ts'

const stone = masonry('lit'), stoneShade = masonry('shaded')

export const humanStyles = [
  { cottageRoof: roofs.red, hallRoof: roofs.slate, farmWidth: 13 },
  { cottageRoof: roofs.violet, hallRoof: roofs.violet, farmWidth: 11 },
] as const

export function humanSettlement(tile: Brush, kind: Location['kind'], style: typeof humanStyles[number]) {
  const { cottageRoof, hallRoof, farmWidth } = style
  const { box, line } = tile
  function house(x: number, y: number, w: number, d: number, h: number, roofing: Roofing) {
    const wooden = roofing === roofs.brown
    gabled(tile, {
      x, y, width: w, depth: d, height: h, rise: 5, eave: 1,
      front: wooden ? planks('lit') : stone,
      side: wooden ? planks('shaded') : stoneShade,
      roof: wooden ? [thatch('lit'), thatch('shaded')] : [shingles(roofing, 'lit'), shingles(roofing, 'shaded')],
      trim: wooden ? '#fdcb65' : roofing[0],
    })
    box(x + Math.floor(w / 2) - 1, y + w / 12 - 4, 3, 5, ink)
    box(x + Math.floor(w / 2), y + w / 12 - 3, 1, 4, '#a86943')
    if (w >= 10) box(x + 2, y - 4, 2, 2, light)
  }

  function block(x: number, y: number, w: number, d: number, h: number) {
    const top = y - h, drop = w / 6
    outlined(tile, part => {
      face(part, x, top, [w, drop], [0, h], stone)
      face(part, x + w, top + drop, [d, -d], [0, h], stoneShade)
      face(part, x, top, [w, drop], [d, -d], (a, b) => b === 0 || a === 0 ? light : '#ba9280')
    })
  }

  function battlements(x: number, y: number, w: number, d: number) {
    for (let a = 0; a <= w - 3; a += 6) block(x + a, y + a / 6, 3, 2, 3)
    for (let b = 0; b < d; b += 5) block(x + w - 3 + b, y + (w - 3) / 6 - b, 3, 2, 3)
  }

  function tower(x: number, y: number, w: number, h: number) {
    const top = y - h
    block(x, y, w, 6, h - 2)
    block(x - 1, top + 5, w + 2, 7, 5)
    battlements(x - 1, top, w + 2, 7)
    box(x + Math.floor(w / 2) - 1, top + 8, 2, 5, ink)
    box(x + Math.floor(w / 2) - 1, top + 10, 1, 3, '#d99456')
  }

  function curtain(x: number, y: number, w: number, h: number) {
    block(x, y, w, 5, h)
    battlements(x, y - h, w, 5)
    arch(tile, x + Math.floor(w / 2) - 3, y + Math.floor(w / 12), 7, h - 1, '#eab585', ink)
  }

  function banner(x: number, y: number) {
    box(x, y, 4, 8, cottageRoof[3])
    box(x, y, 3, 6, cottageRoof[1])
    box(x + 1, y + 1, 1, 2, gold)
  }

  switch (kind) {
    case 'Farmstead':
      for (let i = 0; i < 3; i++) line(-15, -6 + i * 2, -4, -4 + i * 2, i % 2 ? '#855239' : '#c88745', 1)
      house(-9 + (13 - farmWidth) / 2, -2, farmWidth, 7, 7, roofs.brown)
      break
    case 'Village':
      house(-9, -10, 11, 6, 7, roofs.brown)
      house(3, -3, 9, 7, 7, cottageRoof)
      house(-18, -1, 12, 6, 7, cottageRoof)
      break
    case 'Town':
      house(-18, -4, 23, 12, 11, roofs.slate)
      house(5, -1, 9, 6, 7, cottageRoof)
      break
    case 'City':
      house(-18, -10, 11, 6, 9, cottageRoof)
      house(1, -12, 13, 6, 9, roofs.slate)
      tower(-9, -5, 10, 21)
      house(-20, -1, 10, 6, 7, roofs.slate)
      house(4, -1, 11, 6, 8, cottageRoof)
      break
    case 'Outpost':
    case 'Castle':
      tower(-11, -10, 14, 23)
      banner(-6, -20)
      curtain(-16, -3, 27, 9)
      tower(-20, -2, 7, 13)
      tower(8, 0, 7, 15)
      break
    case 'Stronghold':
      tower(-16, -12, 8, 18)
      tower(6, -12, 8, 21)
      house(-11, -7, 18, 8, 13, hallRoof)
      curtain(-19, -3, 32, 10)
      tower(-22, -2, 8, 15)
      tower(10, 0, 8, 17)
      break
    case 'Metropolis':
    case 'Citadel':
    case 'Fortress':
      tower(-14, -15, 8, 20)
      tower(6, -15, 8, 20)
      tower(-8, -7, 13, 26)
      banner(-2, -24)
      if (kind !== 'Fortress') {
        banner(-13, -28)
        banner(9, -28)
      }
      curtain(-21, -3, 36, 12)
      tower(-24, -2, 9, 20)
      tower(9, 0, 8, 20)
      break
  }
}
