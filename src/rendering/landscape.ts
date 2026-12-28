import { cellAt, center, tile, type Ground } from '../terrain.ts'
import { projection, type Level } from '../world.ts'
import { abilityY } from './sheet.ts'
import { blast } from './abilities.ts'
import { castX, castY, shadowInk } from './lighting.ts'
import { random, type pixels } from './pixels.ts'

type Ink = ReturnType<typeof pixels>
type Roll = ReturnType<typeof random>
const stoneTones = [0x815044, 0x986047, 0xab714b, 0xbd8555]

function tree({ box, oval }: Ink, x: number, y: number, r: number, roll: Roll) {
  const greens = roll(3) ? ['#173d38', '#22513b', '#347039', '#528e39', '#81ad3c', '#afcf51']
    : ['#173942', '#1d5147', '#266a4b', '#368357', '#5aa354', '#97c864']
  box(x - 3, y - 10, 6, 12, '#432e2b')
  box(x - 2, y - 8, 2, 9, '#93603a')
  oval(x, y - r - 3, r, r, greens[0])
  for (const [dx, dy] of [[4, 1], [-4, 1], [1, -3], [-2, -6]]) {
    const cx = x + Math.round(dx * r / 10), cy = y - r - 4 + Math.round(dy * r / 10)
    const s = Math.round(r * 0.62)
    oval(cx, cy, s + 1, s + 1, greens[0])
    oval(cx, cy, s, s, greens[1])
    oval(cx - 1, cy - 2, s - 1, s - 2, greens[2])
    for (let k = 0; k < r * 2; k++) {
      const px = roll(s * 2) - s, py = roll(s * 2) - s
      if (px * px + py * py >= (s - 1) ** 2) continue
      box(cx + px - 2, cy + py - 2, 2 + roll(3), 2, greens[(py + px < 0 ? 3 : 1) + roll(3)])
    }
  }
}

function peak({ box }: Ink, x: number, y: number, size: number, roll: Roll) {
  const h = Math.round(size * 1.65)
  const snow = h * 0.38
  for (let j = 0; j <= h; j++) {
    const r = Math.round(j * size / h)
    const ridge = Math.floor(j * 0.18 + Math.sin(j / 4) * 2)
    const left = x - r - roll(2), right = x + r + roll(2)
    box(left - 2, y - h + j, right - left + 4, 3, '#393340')
    for (let u = left; u <= right; u++) {
      const dx = u - x
      const capped = j + Math.sin(dx * 0.61) * 2 + Math.cos(dx / 3) * 3 < snow
      const lit = dx < ridge
      const crack = Math.sin((dx + j * 0.51) / 2) + Math.cos((dx - j / 3) / 3) + roll(3) / 4
      const stone = lit ? (crack > 0 ? '#a6957e' : '#83786c') : (crack > 1 ? '#69606a' : '#534c5e')
      const ice = lit ? '#fff5d5' : '#a2b8c5'
      box(u, y - h + j, 1, 1, capped ? ice : u - left < 2 ? '#dfbd8e' : stone)
    }
  }
}

export const landscapeY = abilityY + blast.size
export const forestFade = 110
const treeTile = { width: 40, top: 44, height: 46 }
const peakTile = { width: 72, top: 56, height: 59 }
export const landscapeHeight = peakTile.height
const variants = 3
const trees = Array.from({ length: 10 * variants }, (_, i) => ({
  u: i * treeTile.width, radius: 8 + Math.floor(i / variants),
}))
const smallPeaks = 6
const peaks = Array.from({ length: smallPeaks + 13 }, (_, i) => ({
  u: trees.length * treeTile.width + i * peakTile.width,
  radius: i < smallPeaks ? 8 + i : 21 + i - smallPeaks,
}))
type Landmark = { x: number, y: number, u: number, width: number, top: number, height: number }

export function paintLandmarks(brush: Ink) {
  const roll = random(87)
  for (const { u, radius } of trees) tree(brush, u + treeTile.width / 2, landscapeY + treeTile.top, radius, roll)
  for (const { u, radius } of peaks) peak(brush, u + peakTile.width / 2, landscapeY + peakTile.top, radius, roll)
}

export function paintLandscape(brush: Ink, level: Level, roll: Roll) {
  const { canvas, ctx, box, line } = brush
  const { width, height, terrain } = level
  const cx = canvas.width / 2, cy = canvas.height / 2
  const landmarks: Landmark[] = []
  function plant(x: number, y: number, radius: number) {
    const { u } = trees[(radius - 8) * variants + roll(variants)]
    brush.oval(x + castX(radius), y + castY(radius), radius + 2, Math.ceil(radius / 2), shadowInk + '61')
    landmarks.push({ x: x - cx, y: y - cy, u, ...treeTile })
  }
  function mountain(x: number, y: number, index: number) {
    const { u, radius } = peaks[index]
    brush.oval(x + castX(radius), y + 1, radius, Math.floor(radius / 3), shadowInk + '61')
    landmarks.push({ x: x - cx, y: y - cy, u, ...peakTile })
  }
  if (terrain) {
    const ground = (x: number, y: number): Ground => {
      if (Math.abs(x) >= width / 2 || Math.abs(y) >= height / 2) return 'grass'
      return terrain.cells[cellAt(level, x, y)]
    }
    const relief = (kind: Ground) => kind === 'water' || kind === 'ravine' || kind === 'cliff'
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    for (let py = Math.ceil(-height * projection / 2); py < height * projection / 2; py++) {
      for (let px = -width / 2; px < width / 2; px++) {
        const y = py / projection
        const base = ground(px, y)
        if (!relief(base) && !relief(ground(px - 4, y)) && !relief(ground(px + 4, y))
          && !relief(ground(px, y - 4)) && !relief(ground(px, y + 4))) continue
        // Smooth tile corners without moving the banks more than a few pixels.
        const x = px + 1.7 * Math.sin(y / 5) + Math.sin(y / 2)
        const v = y + 2 * Math.cos(px / 7) + Math.sin(px / 3)
        const kind = ground(x, v)
        if (!relief(kind)) continue
        const north = ground(x, v - 3) !== kind
        const south = ground(x, v + 3) !== kind
        const side = ground(x + 2, v) !== kind || ground(x - 2, v) !== kind
        const facet = Math.floor(x / 6) + Math.round(Math.sin(x / 11) * 2)
        const band = (facet + Math.floor(v / 8) * 5 + roll(2)) & 3
        let color: number
        if (kind === 'water') {
          const shallow = ground(x, v + 10) !== kind || ground(x - 8, v) !== kind || ground(x + 8, v) !== kind
          color = north ? 0x624139 : south ? 0xb7ecbf : side ? 0x68d8c3 : ground(x, v - 8) !== kind ? 0x20556a
            : shallow ? 0x3bb6bd : Math.sin(x / 16 + y / 6) > 0 ? 0x248ead : 0x2584a9
        } else {
          const ledge = kind === 'cliff'
          const deep = !ledge && ground(x, v - 16) === kind
          const rock = stoneTones[band]
          color = north ? 0xe7be70 : south || side ? 0x543b38 : deep ? 0x382937
            : !ledge && ground(x, v - 9) === kind ? 0x623b36 : rock
          if (ledge) {
            if (ground(x, v - 5) === 'high') color = 0xd8dc69
            else if (ground(x, v + 5) === 'high') color = 0x799439
            else if (ground(x, v - 24) === 'high' && !south) color = stoneTones[facet & 3]
            else if (ground(x, v + 30) === 'high') color = north ? 0x537239 : 0x829c41
          }
        }
        const i = ((cy + py) * canvas.width + cx + px) * 4
        image.data[i] = color >> 16
        image.data[i + 1] = (color >> 8) & 255
        image.data[i + 2] = color & 255
      }
    }
    ctx.putImageData(image, 0, 0)

    terrain.cells.forEach((kind, i) => {
      if (kind === 'grass' || kind === 'high') return
      const p = center(level, i)
      const x = cx + p.x, y = cy + Math.round(p.y * projection)
      if (kind === 'tree') plant(x, y, 8 + roll(5))
      if (kind === 'mountain') {
        brush.oval(x, y, 10, 6, '#615353')
        if ((i % (width / tile)) % 3 === 0 && Math.floor(i / (width / tile)) % 3 === 0) {
          mountain(x, y + 6, smallPeaks + roll(13))
        } else if (roll(3) === 0) mountain(x, y + 3, roll(smallPeaks))
      }
      if (kind === 'slope') {
        for (let j = -3; j < 4; j += 4) {
          box(x - 6, y + j, 12, 2, '#ae7046')
          box(x - 6, y + j, 12, 1, '#f9d488')
        }
      }
      if (kind === 'water') {
        if (!roll(3)) {
          const left = x - 5 + roll(5), top = y - 3 + roll(7)
          box(left, top, 3 + roll(6), 1, roll(3) ? '#60d3cf' : '#b6f3dd')
          if (!roll(3)) box(left + 3, top - 2, 4, 1, '#66c5cb')
        }
        if (ground(p.x, p.y + tile) !== kind && !roll(3)) {
          for (let j = 0; j < 5; j++) {
            const dx = x - 5 + roll(11)
            line(dx, y + 6, dx + roll(5) - 2, y - roll(6), j % 2 ? '#487535' : '#789937', 2)
          }
        }
      }
    })
  }
  // Fade the impassable forest out to the page color on very tall or wide screens.
  for (let y = -cy; y < cy + 20; y += 12) {
    for (let x = -cx; x < cx; x += 16) {
      const depth = Math.max(Math.abs(x) - width / 2, Math.abs(y) - height * projection / 2)
      if (depth < 8) continue
      plant(cx + x + roll(7) - 3, cy + y + roll(6), 11 + roll(7))
    }
  }
  for (const [dx, dy] of [[cx, 0], [-cx, 0], [0, cy], [0, -cy]]) {
    const fade = ctx.createLinearGradient(cx, cy, cx + dx, cy + dy)
    fade.addColorStop(1 - forestFade / Math.abs(dx || dy), '#17393800')
    fade.addColorStop(1, '#173938')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  return landmarks
}
