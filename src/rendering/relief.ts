import { basaltFace, basaltRim, cinders, lavaColor } from './inferno.ts'
import type { Level } from '../world.ts'
import { contour, paint, tone, type Grain } from './contour.ts'
import type { pixels } from './pixels.ts'

const water = [0x17496c, 0x18587e, 0x1c668f, 0x227799, 0x288ca7, 0x38a9b5, 0x5dc5be, 0x8cdbbf, 0xc3ebc7]
const sand = [0x8e674b, 0xb48a58, 0xd3aa68, 0xe7c579, 0xf2da90]
const sandstone = [0x412f39, 0x593b3b, 0x73473e, 0x8e5541, 0xa86847, 0xbe8050, 0xd69c5f, 0xe9b86d, 0xf9d98b]
const turf = [0x455b36, 0x597332, 0x708931, 0x829e3a, 0x9db744, 0xb9cc52, 0xd9df68]

export function waterColor(x: number, y: number, d: number, north: number, noise: Grain) {
  const grit = noise(x, y)
  const wave = noise(x / 6, y) + noise(x / 13, y / 3) * .5
  if (d < 1.6 + wave) return north < 0 ? 0x806044 : 0xe2f3cb
  const shade = Math.max(0, -north * .42)
  const depth = 2.3 + 5.3 * Math.exp(-d / 14) + noise(x / 25, y / 17) * .8 - shade
  return tone(water, depth + wave * .95 + grit * .3 + (wave > .96 ? 2.5 : 0))
}

export type HillColumn = { x: number, top: number, base: number, bottom: number }

const rise = 14

export function hillContour(level: Level) {
  const hill = contour(level, ['high', 'cliff'])
  const ramp = contour(level, ['slope'])
  const depth = (x: number, y: number) =>
    Math.max(hill.depth(x, y), Math.min(hill.depth(x, y + rise), -ramp.depth(x, y + rise / 2)))
  return { ...hill, top: hill.top - rise, depth, footprint: hill.depth, ramp }
}

export function paintRelief(brush: ReturnType<typeof pixels>, level: Level, noise: Grain, hill: ReturnType<typeof hillContour>) {
  const { ctx, canvas, line } = brush
  const inferno = level.biome === 'inferno'
  const stone = inferno ? basaltFace : sandstone
  const grass = inferno ? basaltRim : turf
  const shore = inferno ? cinders : sand
  const liquid = inferno ? lavaColor : waterColor
  const cx = canvas.width / 2, cy = canvas.height / 2
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const rim = contour(level, ['high', 'slope'])
  const columns: HillColumn[] = []
  const last: HillColumn[] = []
  const reeds = []
  for (const kind of ['water', 'ravine', 'cliff'] as const) {
    const { left, right, top, bottom, depth } = kind === 'cliff' ? hill : contour(level, [kind])
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const grit = noise(x, y)
        const u = x + noise(x / 10, y / 7) * 2.5
        const v = y + noise(y / 6, x / 11) * 2
        const d = depth(u, v) + grit * .65
        if (d < -5) continue
        const north = depth(u, v - 5)
        let color: number
        if (kind === 'water') {
          if (d < -3.4 + noise(x / 12, y / 9) * 2) continue
          color = d < 0 ? tone(shore, 3.8 + d * .48 + grit) : liquid(x, y, d, north, noise)
          if (!inferno && Math.abs(d) < 1 && north > 2 && grit > .84) reeds.push({ x: cx + x, y: cy + y })
        } else {
          const fold = noise((x + y * .38) / 5, y / 11)
          const light = noise((x + y * .38) / 12, y / 17) * 1.4 + fold * 1.9 + grit * .8
          if (kind === 'ravine') {
            if (d < -2.6) continue
            const wall = depth(u, v - 13 + fold * 3)
            if (d < 0) color = tone(grass, (north < d ? 5 : 2) + light * .6)
            else if (north > d && d < 2) color = tone(stone, 1 + light * .5)
            else if (wall < 0) color = tone(stone, 3.5 - north * .47 + light)
            else color = inferno ? tone(cinders, 2 + light) : tone([0x2d2332, 0x382735, 0x472d37], 1 + light * .48)
          } else {
            const plateau = rim.depth(u, v)
            if (hill.ramp.depth(u, v) > -1) continue
            if (d >= 0) {
              const previous = last[x - left]
              if (previous?.bottom === y) previous.bottom++
              else {
                // A ramp or a narrow corner can expose less than the full rise.
                let base = y
                while (base < y + rise && hill.footprint(u, v + (base - y)) < 0) base++
                const column = { x, top: y, base, bottom: y + 1 }
                last[x - left] = column
                columns.push(column)
              }
            }
            if (plateau > 1) continue
            // The rock face narrows around the sides until the plateau hides it at the back.
            const exposure = (depth(u, v - 14) - depth(u, v + 14)) / 2
            const faceWidth = Math.max(0, 10 + exposure)
            const inner = Math.max(plateau, d - faceWidth)
            if (inner > 1 && d > 2) continue
            const facing = (rim.depth(u - 4, v - 19) - rim.depth(u + 4, v + 19)) / 22
            if (d < 0) {
              if (d < -4 + grit || (north < 0 && depth(u - 4, v) < 0)) continue
              color = tone(grass, 1.5 - d * .5 + light * .38)
            } else if (inner > -3) {
              color = tone(grass, 5 + Math.abs(facing) + light * .52)
            } else {
              const ledge = noise(x / 9, y / 3) + grit * .32
              const base = Math.min(1, d / 6)
              color = tone(stone, 3.1 + facing + light + ledge + base - (d < 2 ? 2 : 0))
            }
          }
        }
        paint(image, cx + x, cy + y, color)
      }
    }
  }
  ctx.putImageData(image, 0, 0)
  for (const { x, y } of reeds) {
    for (let j = -3; j <= 3; j++) {
      const h = Math.round(5 + noise(x + j, y) * 4)
      line(x + j, y, x + j * 1.5, y - h, j % 2 ? '#456633' : '#829b36', 1)
    }
  }
  return columns
}
