import type { Location } from '../generation/campaign.ts'
import { pixels, random } from './pixels.ts'

type Ink = ReturnType<typeof pixels>

function pine({ box, oval }: Ink, x: number, y: number, size: number) {
  oval(x + 2, y, size, 2, '#395d46')
  box(x - 1, y - 5, 3, 6, '#593e36')
  for (let i = 0; i < size * 2; i++) {
    const w = Math.floor(i / 2) + (i % 4 === 3 ? 1 : 0)
    const top = y - size * 2 - 2 + i
    box(x - w, top, 2 * w + 1, 2, '#164443')
    box(x - w, top, w + 1, 1, i % 4 === 0 ? '#78ae45' : '#36804b')
  }
}

function peak({ box, oval }: Ink, x: number, y: number, size: number, lava: boolean) {
  oval(x + 3, y, size, 3, lava ? '#512939' : '#527244')
  for (let i = 0; i < size; i++) {
    const top = y - size + i
    const cap = i < size / 3
    box(x - i, top, 2 * i + 1, 2, lava ? '#382638' : '#444052')
    box(x - i, top, i + 1, 1, lava ? cap ? '#ffb335' : '#a14642' : cap ? '#fff1ce' : '#b99b80')
    box(x + 1, top, i, 1, lava ? cap ? '#ff5431' : '#623044' : cap ? '#a4bfca' : '#716276')
  }
}

// Each strip meets the next at a crossroads halfway between the coasts.
export function paintRegion(seed: number, sites: Location[], conquered: number | undefined, first: boolean) {
  const roll = random(seed ^ Math.imul(sites[0].number, 0x85ebca6b))
  const ink = pixels(320, 84)
  const { box, oval, canvas } = ink
  const shores = [roll(628) / 100, roll(628) / 100]
  const bands = ['#297e99', '#43a5ae', '#ade6cc', '#dbc580', '#829a45', '#92b852']
  box(0, 0, 320, 84, '#21648a')
  for (let y = 0; y < 84; y++) {
    const [left, right] = shores.map(phase => Math.round(34 + Math.sin(y * Math.PI / 84)
      * (22 * Math.sin(phase + y / 16) + 6 * Math.sin(y / 4) + roll(5))))
    for (const [i, offset] of [15, 8, 3, 2, -2, -5].entries()) {
      box(left - offset, y, 320 - left - right + offset * 2, 1, bands[i])
    }
    for (const x of [roll(left), 320 - roll(right)]) box(x, y, 2 + roll(5), 1, '#abeee957')
    for (const site of sites) {
      if (site.biome !== 'inferno') continue
      const spread = 65 * Math.sin(Math.PI * y / 84) ** .55
      const center = site.x * 3.2 + 8 * Math.sin(y / 7)
      const start = Math.max(left + 5, center - spread + roll(5))
      const end = Math.min(315 - right, center + spread - roll(5))
      if (end <= start) continue
      box(start, y, end - start, 1, '#b46943')
      if (end - start > 20) box(start + 5, y, end - start - 10, 1, '#824041')
      if (end - start > 60) box(center + 26 * Math.sin(y / 9), y, 1 + roll(3), 1, '#ff863d')
    }
  }
  for (let i = 0; i < 410; i++) box(61 + roll(198), roll(84), 1 + roll(3), 1, roll(2) ? '#fff68a44' : '#243a373d')
  for (let i = 0; i < 13; i++) {
    const x = 68 + roll(185), y = 17 + roll(62)
    const lava = sites.some(site => site.biome === 'inferno' && Math.abs(site.x * 3.2 - x) < 52)
    if (lava || roll(4) === 0) peak(ink, x, y, 8 + roll(8), lava)
    else for (let j = 0; j < 5; j++) pine(ink, x + roll(17) - 8, y + j - 2, 4 + roll(3))
  }
  for (const site of sites) {
    const x = site.x * 3.2, y = site.y * .84
    const active = conquered === undefined || conquered === site.seed
    for (const direction of first ? [-1] : [-1, 1]) {
      const bend = roll(25) - 12
      const path = Array.from({ length: 121 }, (_, i) => {
        const t = i / 120
        return [x + (160 - x) * t + bend * Math.sin(t * Math.PI * 2),
          y + (direction < 0 ? -y : 84 - y) * t + 3 * Math.sin(t * Math.PI * 2)]
      })
      for (const [r, color] of (active ? ['#735033', '#c78545', '#ffe196'] : ['#59713c', '#9c994f']).entries()) {
        for (const [px, py] of path) oval(px, py, 3 - r, 3 - r, color)
      }
    }
  }
  canvas.setAttribute('aria-hidden', 'true')
  return canvas
}

export function marker({ race, number }: Location, cleared: boolean) {
  const { box, oval, canvas } = pixels(40, 36)
  const demon = race === 'demons'
  const roof = cleared ? '#20b69d' : demon ? '#f65d29' : '#e13735'
  const wall = demon ? '#a16b74' : '#ffe3a2'
  const shade = demon ? '#733854' : '#b5805b'
  const edge = '#312239'
  oval(20, 31, 19, 4, '#36243470')
  box(19, 1, 2, 16, edge)
  box(20, 1, 13, 8, edge)
  box(20, 2, 12, 6, roof)
  box(20, 2, 12, 1, '#fff6ad')
  box(22, 4, 3, 2, '#fff6ad')
  function tower(x: number, y: number, w: number) {
    box(x - w, y, 2 * w + 1, 32 - y, edge)
    box(x - w + 2, y, 2 * w - 3, 30 - y, wall)
    box(x + 1, y, w - 2, 30 - y, shade)
    for (let i = 0; i <= w + 1; i++) {
      box(x - i, y + i - w, 2 * i + 1, 2, edge)
      if (i > 1) box(x - i + 2, y + i - w, 2 * i - 3, 1, roof)
    }
    box(x - 1, y + 4, 3, 4, edge)
  }
  tower(20, 18, 8)
  if (number >= 3) for (const x of [8, 32]) tower(x, number < 5 ? 23 : 19, 5)
  box(16, 25, 9, 7, edge)
  box(18, 23, 5, 2, edge)
  box(18, 26, 5, 4, cleared ? '#52edc9' : '#8a4331')
  canvas.setAttribute('aria-hidden', 'true')
  return canvas
}
