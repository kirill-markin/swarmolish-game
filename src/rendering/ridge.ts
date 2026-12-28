import { basaltRim } from './inferno.ts'
import type { Level } from '../world.ts'
import { contour } from '../contour.ts'
import { paint, tone, type Grain } from './contour.ts'
import { castX, castY, shadowInk } from './lighting.ts'
import { pixels } from './pixels.ts'
import { basalt, granite, rockBlock, rockPixel } from './rock.ts'

export const ridgeHeight = 192
const maxRise = 84
const grassland = [0x414832, 0x596331, 0x718237, 0x879a3c, 0xa2b647, 0xc3ca57]

export function ridge(level: Level, brush: ReturnType<typeof pixels>, noise: Grain, start: number) {
  const { left, right, top, bottom, depth } = contour(level, ['mountain'])
  if (right < left) return
  const rock = level.biome === 'inferno' ? basalt : granite
  const turf = level.biome === 'inferno' ? basaltRim : grassland
  const strip = pixels(right - left, ridgeHeight)
  const image = strip.ctx.createImageData(strip.canvas.width, ridgeHeight)
  const shadow = pixels(right - left + castX(maxRise) + 4, bottom - top + castY(maxRise) + 4)
  const columns = []
  function elevation(x: number, y: number) {
    const d = depth(x, y)
    if (d <= 0) return 0
    const spine = 1 - Math.abs(noise(x / 28, y / 26))
    const fold = Math.abs(noise((x + y * .7) / 17, y / 28))
    const h = (d + 4) * (.23 + .95 * spine - .52 * fold) + Math.min(d, 9) * 1.35
    return Math.min(maxRise, h)
  }
  // Rasterize each section from back to front. Give its sprite the depth of
  // the near foothill so units can pass behind the crest and in front of it.
  for (let u = 0; u < right - left; u += rockPixel) {
    const width = Math.min(rockPixel, right - left - u)
    const x = left + u + Math.floor(width / 2)
    const put = (y: number, color: number) => {
      for (let i = 0; i < width; i++) paint(image, u + i, y, color)
    }
    let foot = bottom
    while (foot >= top && !(elevation(x, foot) > 0)) foot--
    if (foot < top) continue
    let previous = ridgeHeight
    let summit = ridgeHeight
    for (let y = top; y <= foot; y++) {
      const h = elevation(x, y)
      if (h <= 0) {
        previous = ridgeHeight
        continue
      }
      if (y % 2 === 0) shadow.box(u + castX(h), y - top + castY(h), 4, 4, shadowInk)
      const sy = rockBlock(y)
      const dx = (elevation(x + 3, sy) - elevation(x - 3, sy)) / 6
      const dy = (elevation(x, sy + 3) - elevation(x, sy - 3)) / 6
      const light = (dx * .88 + dy * .45 + .5) / Math.hypot(dx, dy, 1)
      const row = ridgeHeight - 1 + rockBlock(y - h) - foot
      const from = previous === ridgeHeight ? ridgeHeight - 1 + y - foot : previous
      for (let j = Math.min(row, from); j <= Math.max(row, from); j++) {
        const v = rockBlock(j + foot)
        const seam = noise((x + v * .62) / 8, v / 13)
        const value = 3 + light * 3.2 + seam * 1.4
        const grass = h < 6 + seam * 5 || (h < 17 && dy > -.35 && seam > .35)
        put(j, grass ? tone(turf, value * .7) : tone(rock, value))
      }
      previous = row
      summit = Math.min(summit, row)
      if (y === foot || elevation(x, y + 1) <= 0) {
        const base = ridgeHeight - 1 + y - foot
        for (let j = row + 1; j <= base; j++) {
          const value = 2.7 + light + noise(x / 6, rockBlock(j + foot) / 6) * 1.8
          put(j, tone(turf, value + (j - base) * .23))
        }
      }
    }
    shadow.oval(u + 3, foot - top + 1, 3, 2, shadowInk)
    put(summit, rock[1])
    columns.push({ x: left + u + width / 2, y: foot, u: start + u, width, top: ridgeHeight - 1, height: ridgeHeight })
  }
  brush.ctx.save()
  brush.ctx.globalAlpha = .32
  brush.ctx.drawImage(shadow.canvas, brush.canvas.width / 2 + left, brush.canvas.height / 2 + top)
  brush.ctx.restore()
  strip.ctx.putImageData(image, 0, 0)
  return { canvas: strip.canvas, columns }
}
