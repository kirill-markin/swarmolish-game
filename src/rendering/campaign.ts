import { connected, rowHeight, spacing, type Kingdom, type Location } from '../generation/campaign.ts'
import { grain, paint, tone } from './contour.ts'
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

const grass = [0x568447, 0x679846, 0x77a846, 0x89b74c, 0x99c156, 0xaace61, 0xb4d871]
const ash = [0x462d40, 0x5b3545, 0x6a3a47, 0x79404a, 0x894549, 0x9b5048, 0xaf5b45]
const chunk = 256

export function landscape(world: Kingdom) {
  const noise = grain(world.seed)
  function tile(left: number, top: number) {
    const ink = pixels(chunk, chunk)
    const image = ink.ctx.createImageData(chunk, chunk)
    for (let j = 0; j < chunk; j++) {
      const y = top + j
      for (let i = 0; i < chunk; i++) {
        const x = left + i
        const heat = world.heat(x, y)
        const fine = noise(x / 4, y / 3)
        const elevation = noise(x / 54, y / 46) + .36 * noise(x / 17, y / 12) + .11 * fine
        const texture = 3.6 + 2.4 * elevation + fine + .55 * noise(x, y)
        // Keep a dry clearing around the possible settlement positions.
        const row = Math.round(y / rowHeight)
        const dx = (x / spacing - (row & 1) / 2)
        const dry = Math.hypot((dx - Math.round(dx)) * spacing, y - row * rowHeight)
        const depth = Math.min(-elevation - .64, (dry - 31) / 17, Math.abs(heat) - .045)
        const color = depth > 0 ? heat > 0
          ? depth < .06 ? 0x442438 : depth < .13 ? 0xfc5424 : fine > .4 ? 0xffca45 : 0xff8826
          : depth < .06 ? 0xd7c272 : depth < .1 ? 0xb8dcab : depth < .18 ? 0x4ab5aa : depth < .32 ? 0x2d99ac : 0x277796
          : Math.abs(heat) < .045 ? 0xb8894e : tone(heat > 0 ? ash : grass, texture)
        paint(image, i, j, color)
      }
    }
    ink.ctx.putImageData(image, 0, 0)
    // Regenerate the same fringe in adjoining tiles for trees and peaks straddling a seam.
    for (let y = top - 8; y < top + chunk + 24; y += 8) {
      for (let x = left - 24; x < left + chunk + 16; x += 8) {
        const roll = random(world.seed ^ Math.imul(x, 73856093) ^ Math.imul(y, 19349663))
        const px = x + roll(8), py = y + roll(8)
        const lava = world.heat(px, py) > 0
        const high = noise(px / 54, py / 46)
        if (high < -.25) continue
        if (high > .63 && roll(3)) peak(ink, px - left, py - top, 7 + roll(9), lava)
        else if (noise(px / 29 + 75, py / 26) > .21 && roll(5)) {
          if (lava) peak(ink, px - left, py - top, 3 + roll(5), true)
          else pine(ink, px - left, py - top, 4 + roll(3))
        } else if (roll(4) === 0) {
          ink.box(px - left, py - top, 2, 1, lava ? '#ff9258' : '#f9eb98')
        }
      }
    }
    const canvas = ink.canvas
    canvas.style.left = left + 'px'
    canvas.style.top = top + 'px'
    return canvas
  }

  const cache = new Map<string, HTMLCanvasElement>()
  return (left: number, top: number, right: number, bottom: number) => {
    const tiles = []
    const visible = new Set<string>()
    for (let y = Math.floor(top / chunk) * chunk; y <= bottom; y += chunk) {
      for (let x = Math.floor(left / chunk) * chunk; x <= right; x += chunk) {
        const key = x + ',' + y
        visible.add(key)
        if (!cache.has(key)) cache.set(key, tile(x, y))
        tiles.push(cache.get(key)!)
      }
    }
    for (const key of cache.keys()) if (!visible.has(key)) cache.delete(key)
    return tiles
  }
}

export function routes(world: Kingdom, sites: Location[], owned: ReadonlyMap<number, Location>, targets: Set<number>) {
  let territory = '', border = '', roads = '', open = '', taken = ''
  for (const site of sites) {
    const { x, y, id } = site
    const neighbors = world.neighbors(site)
    if (owned.has(id)) {
      const corners = neighbors.map((a, i) => {
        const b = neighbors[(i + 1) % 6]
        return Math.round((x + a.x + b.x) / 3) + ',' + Math.round((y + a.y + b.y) / 3)
      })
      territory += 'M' + corners.join('L') + 'Z'
      neighbors.forEach((neighbor, i) => {
        if (!owned.has(neighbor.id)) border += 'M' + corners[(i + 5) % 6] + 'L' + corners[i]
      })
    }
    for (const other of neighbors) {
      if (id > other.id || !connected(site, other)) continue
      const roll = random(site.seed ^ other.seed)
      const dx = other.x - x, dy = other.y - y
      const bend = () => roll(37) - 18
      const path = `M${x},${y}c${dx / 3 + bend()},${dy / 3 + bend()} ${dx * 2 / 3 + bend()},${dy * 2 / 3 + bend()} ${dx},${dy}`
      if (owned.has(id) && owned.has(other.id)) taken += path
      else if ((owned.has(id) && targets.has(other.id)) || (owned.has(other.id) && targets.has(id))) open += path
      else roads += path
    }
  }
  return `<path fill="#24dab855" d="${territory}"/>
    <path stroke="#105958" stroke-width="3" d="${border}"/>
    <path stroke="#7fffea" stroke-width="1.5" d="${border}"/>
    <path stroke="#562c2d99" stroke-width="4" d="${roads}"/>
    <path stroke="#dbaf74" stroke-width="2" d="${roads}"/>
    <path stroke="#62373a" stroke-width="6" d="${open}${taken}"/>
    <path stroke="#ffda71" stroke-width="4" d="${open}"/>
    <path stroke="#fff9cd" stroke-width="2" stroke-dasharray="3 6" d="${open}"/>
    <path stroke="#73ffe1" stroke-width="3" d="${taken}"/>`
}

export function marker({ race, difficulty }: Location, cleared: boolean) {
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
  if (difficulty >= 3) for (const x of [8, 32]) tower(x, difficulty < 5 ? 23 : 19, 5)
  if (demon) for (const x of [6, 32]) {
    box(x, 13, 2, 9, edge)
    box(x, 13, 1, 5, '#ff973d')
  }
  if (difficulty >= 7) for (const x of [3, 10, 26, 33]) box(x, 23, 4, 3, wall)
  box(16, 25, 9, 7, edge)
  box(18, 23, 5, 2, edge)
  box(18, 26, 5, 4, cleared ? '#52edc9' : '#8a4331')
  canvas.setAttribute('aria-hidden', 'true')
  return canvas
}
