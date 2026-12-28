import type { Location } from '../generation/campaign.ts'
import { face, gabled, longhouse, masonry, outlined, roofs, type Hall, type Roofing } from './architecture.ts'
import { ink, type Brush } from './masonry.ts'
import { pixels } from './pixels.ts'

const width = 48, height = 43
const ember = ['#ffc56c', '#ea633c', '#b63b40', '#683044'] as const
const ochre = ['#ffe19a', '#d99945', '#a7653f', '#593745'] as const

function sprite({ race, kind }: Location, cleared: boolean) {
  const tile = pixels(width, height)
  const { box, line, oval } = tile
  const demon = race === 'demons'
  const colors: Roofing = cleared ? roofs.green : demon ? ember : kind === 'Farmstead' ? ochre
    : kind === 'Town' ? roofs.slate : roofs.red
  const [shine, roof, dark, joint] = colors
  const wall = demon ? '#c08a7f' : '#f8d59b'
  const shade = demon ? '#734655' : '#a17962'
  const beam = demon ? '#593245' : '#78503d'
  const stone = (lit: boolean) => demon
    ? (a: number, b: number) => b % 3 === 0 || (a + Math.floor(b / 3) * 2) % 5 === 0 ? lit ? '#9a6869' : '#614150' : lit ? wall : shade
    : masonry(lit ? 'lit' : 'shaded')
  oval(25, 37, 21, 4, '#36243456')
  oval(24, 36, 16, 2, '#291f3380')

  const flagY = kind === 'Castle' || kind === 'Town' ? 3 : 7
  box(22, flagY, 2, 20, ink)
  box(22, flagY, 1, 18, '#eacc9c')
  for (let i = 0; i < 13; i++) {
    const y = flagY + Math.round(1.2 * Math.sin(i / 2.8))
    box(23 + i, y, 1, i < 10 ? 7 : 6, ink)
    box(23 + i, y + 1, 1, i < 10 ? 5 : 4, i < 6 ? roof : dark)
    if (i < 9) box(23 + i, y + 1, 1, 1, shine)
  }

  function house(x: number, y: number, w: number, d: number, h: number, rise: number) {
    const plan: Hall = {
      x, y, width: w, depth: d, height: h, rise, eave: 1,
      front: (a, b) => a === 1 || a === w - 2 || b === 0 ? beam : b === h - 1 ? shade : wall,
      side: (a, b) => a === 0 || b === 0 ? beam : b > 1 && b < 4 && a % 4 === 2 ? '#f2b364' : shade,
      roof: [(a, b) => b % 3 === 0 ? shine : a % 4 === 1 ? dark : roof,
        (a, b) => b % 3 === 0 ? roof : a % 4 === 1 ? joint : dark],
      trim: shine,
    }
    gabled(tile, plan)
    box(x + Math.floor(w / 2) - 1, y + w / 12 - 4, 3, 5, ink)
    box(x + Math.floor(w / 2) - 1, y + w / 12 - 3, 1, 3, beam)
    if (w >= 9) box(x + 2, y - 4, 2, 2, '#ffe4a3')
    if (demon) line(x + w + d - 2, y - h - d + 2, x + w + d, y - h - d - 3, '#d78a56', 1)
  }

  function wallBox(x: number, y: number, w: number, d: number, h: number) {
    const drop = w / 6
    outlined(tile, part => {
      face(part, x, y - h, [w, drop], [0, h], stone(true))
      face(part, x + w, y + drop - h, [d, -d], [0, h], stone(false))
      face(part, x, y - h, [w, drop], [d, -d], (a, b) => b === 0 || a === 0 ? wall : shade)
    })
  }
  function tower(x: number, y: number, h: number) {
    wallBox(x, y, 7, 5, h - 3)
    const top = y - h
    wallBox(x - 1, top + 5, 9, 6, 4)
    for (const [px, py] of [[x + 4, top - 4], [x + 11, top - 3], [x - 1, top + 1], [x + 5, top + 2]]) {
      wallBox(px, py + 1, 3, 2, 3)
    }
    box(x + 3, top + 8, 2, 4, ink)
    box(x + 3, top + 10, 1, 2, '#f4a858')
  }

  if (kind === 'Farmstead') {
    for (let i = 0; i < 4; i++) {
      const row = 28 + i * 2
      face(tile, 4, row, [18, 3], [2, -2], a => a % 3 === 1 ? '#d5a155' : '#b57747')
      line(4, row, 22, row + 3, '#754c3a', 1)
    }
    house(18, 33, 12, 9, 8, 6)
    line(5, 36, 19, 38, '#925d42', 1)
    for (const px of [5, 11, 17]) box(px, 34 + (px > 10 ? 1 : 0), 1, 4, '#e5c688')
  } else if (kind === 'Village') {
    house(13, 26, 12, 8, 8, 7)
    house(25, 33, 10, 8, 6, 5)
    house(5, 35, 11, 7, 6, 5)
  } else if (kind === 'Town') {
    const hall: Hall = {
      x: 9, y: 29, width: 23, depth: 8, height: 11, rise: 6, eave: 1,
      front: stone(true), side: stone(false), trim: shine,
      roof: [(a, b) => b % 3 === 0 ? shine : a % 5 === 2 ? dark : roof,
        (a, b) => b % 3 === 0 ? roof : dark],
    }
    longhouse(tile, hall)
    for (const [px, py] of [[4, 35], [17, 36], [30, 35]]) house(px, py, 8, 6, 6, 5)
  } else {
    tower(17, 29, 19)
    wallBox(8, 35, 27, 5, 9)
    for (const px of [14, 20, 26, 32]) wallBox(px, 26 + Math.round((px - 8) / 6), 3, 2, 3)
    tower(3, 36, 16)
    tower(33, 37, 17)
    oval(23, 34, 3, 4, ink)
    box(20, 33, 7, 6, ink)
    box(21, 34, 4, 4, beam)
    box(23, 34, 1, 4, '#f0b970')
    box(21, 24, 5, 6, joint)
    box(22, 24, 3, 5, roof)
    box(22, 25, 1, 2, shine)
  }
  return tile.canvas
}

const icons = new Map<string, HTMLCanvasElement>()
export function marker(site: Location, cleared: boolean) {
  const key = site.kind + site.race + cleared
  if (!icons.has(key)) icons.set(key, sprite(site, cleared))
  const { canvas, ctx } = pixels(width, height)
  ctx.drawImage(icons.get(key)!, 0, 0)
  canvas.setAttribute('aria-hidden', 'true')
  return canvas
}
