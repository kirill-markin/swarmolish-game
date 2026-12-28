import { createKingdom, rowHeight, spacing } from '../generation/campaign.ts'
import { along, ridge, shore } from '../generation/roads.ts'
import type { Tile } from './atlas.ts'
import { grain, paint, tone } from './contour.ts'
import { brushes, random } from './pixels.ts'

type Ink = ReturnType<typeof brushes>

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

// Mark the actual curved routes, including narrow cuts through otherwise impassable terrain.
function clearance(world: ReturnType<typeof createKingdom>, left: number, top: number, size: number) {
  const margin = 32
  const side = size + 2 * margin
  const field = new Uint16Array(side * side).fill(1024)
  function mark(x: number, y: number, r: number, weight: number) {
    const cx = Math.round(x) - left + margin, cy = Math.round(y) - top + margin
    if (cx < -r || cy < -r || cx >= side + r || cy >= side + r) return
    for (let j = Math.max(0, cy - r); j <= Math.min(side - 1, cy + r); j++) {
      const row = j * side, dy = (cy - j) ** 2
      for (let i = Math.max(0, cx - r); i <= Math.min(side - 1, cx + r); i++) {
        const d = ((i - cx) ** 2 + dy) * weight
        if (d < field[row + i]) field[row + i] = d
      }
    }
  }
  for (let j = Math.floor(top / rowHeight) - 2; j <= Math.ceil((top + size) / rowHeight) + 2; j++) {
    for (let i = Math.floor(left / spacing) - 2; i <= Math.ceil((left + size) / spacing) + 2; i++) {
      const site = world.at(i, j)
      mark(site.x, site.y, 38, .1)
      for (const road of world.roads(site)) {
        if (road.a.id !== site.id) continue
        if (Math.max(road.a.x, road.b.x) < left - 96 || Math.min(road.a.x, road.b.x) > left + size + 96
          || Math.max(road.a.y, road.b.y) < top - 96 || Math.min(road.a.y, road.b.y) > top + size + 96) continue
        for (let k = 1; k < 32; k++) {
          const { x, y } = along(road, k / 32)
          mark(x, y, 18, 1)
        }
      }
    }
  }
  return (x: number, y: number) => field[(y + margin) * side + x + margin]
}

function painter(seed: number) {
  const world = createKingdom(seed)
  const noise = grain(seed)
  return ({ left, top, size: chunk }: Tile) => {
    const canvas = new OffscreenCanvas(chunk, chunk)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('World map requires an OffscreenCanvas 2D context')
    const ink = brushes(ctx)
    const distance = clearance(world, left, top, chunk)
    const image = ctx.createImageData(chunk, chunk)
    for (let j = 0; j < chunk; j++) {
      const y = top + j
      for (let i = 0; i < chunk; i++) {
        const x = left + i
        const heat = world.heat(x, y)
        const fine = noise(x / 4, y / 3)
        const elevation = world.height(x, y) + .12 * noise(x / 14, y / 12) + .07 * fine
        const texture = 3.6 + 2.4 * elevation + fine + .55 * noise(x, y)
        const depth = Math.min(shore - elevation, (distance(i, j) - 42) / 190, Math.abs(heat) - .045)
        const color = depth > 0 ? heat > 0
          ? depth < .06 ? 0x442438 : depth < .13 ? 0xfc5424 : fine > .4 ? 0xffca45 : 0xff8826
          : depth < .06 ? 0xd7c272 : depth < .1 ? 0xb8dcab : depth < .18 ? 0x4ab5aa : depth < .32 ? 0x2d99ac : 0x277796
          : Math.abs(heat) < .045 ? 0xb8894e : tone(heat > 0 ? ash : grass, texture)
        paint(image, i, j, color)
      }
    }
    ctx.putImageData(image, 0, 0)
    // Regenerate the same fringe in adjoining tiles for trees and peaks straddling a seam.
    for (let y = top - 8; y < top + chunk + 24; y += 8) {
      for (let x = left - 24; x < left + chunk + 16; x += 8) {
        const roll = random(world.seed ^ Math.imul(x, 73856093) ^ Math.imul(y, 19349663))
        const px = x + roll(8), py = y + roll(8)
        const lava = world.heat(px, py) > 0
        const high = world.height(px, py)
        const gap = distance(px - left, py - top)
        if (high < -.26 || gap < 80) continue
        if (high > ridge && gap > 140) peak(ink, px - left, py - top, 8 + roll(10), lava)
        else if (noise(px / 29 + 75, py / 26) > .21 && roll(5)) {
          if (lava) peak(ink, px - left, py - top, 3 + roll(5), true)
          else pine(ink, px - left, py - top, 4 + roll(3))
        } else if (roll(4) === 0) {
          ink.box(px - left, py - top, 2, 1, lava ? '#ff9258' : '#f9eb98')
        }
      }
    }
    return canvas.transferToImageBitmap()
  }
}

let paintTile: ReturnType<typeof painter>
self.onmessage = ({ data }: MessageEvent<number | Tile>) => {
  if (typeof data === 'number') {
    paintTile = painter(data)
    return
  }
  const bitmap = paintTile(data)
  self.postMessage(bitmap, { transfer: [bitmap] })
}
