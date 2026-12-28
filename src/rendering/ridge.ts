import { basaltFace, basaltRim } from './inferno.ts'
import type { Level } from '../world.ts'
import { contour } from '../contour.ts'
import { paint, tone, type Grain } from './contour.ts'
import { castX, castY, shadowInk } from './lighting.ts'
import { pixels } from './pixels.ts'

export const ridgeHeight = 192
const maxRise = 84
const granite = [0x423544, 0x564653, 0x69555a, 0x826861, 0x9b7d6a, 0xb59173, 0xcea879, 0xe7c78c, 0xffe6aa]
const grassland = [0x414832, 0x596331, 0x718237, 0x879a3c, 0xa2b647, 0xc3ca57]

export function ridge(level: Level, brush: ReturnType<typeof pixels>, noise: Grain, start: number) {
  const { left, right, top, bottom, depth } = contour(level, ['mountain'])
  if (right < left) return
  const rock = level.biome === 'inferno' ? basaltFace : granite
  const turf = level.biome === 'inferno' ? basaltRim : grassland
  const strip = pixels(right - left, ridgeHeight)
  const image = strip.ctx.createImageData(strip.canvas.width, ridgeHeight)
  const shadow = pixels(right - left + castX(maxRise) + 4, bottom - top + castY(maxRise) + 4)
  const columns = []
  function elevation(x: number, y: number) {
    const d = depth(x, y) + noise(x / 5, y / 4) * 2
    if (d <= 0) return 0
    const spine = 1 - Math.abs(noise(x / 27, y / 21))
    const fold = Math.abs(noise((x + y * .38) / 10, y / 12))
    const height = (d + 4) * (.41 + .75 * spine - .36 * fold) + Math.min(d, 9) * 1.52
    return Math.min(maxRise, height)
  }
  // Rasterize each section from back to front. Give its sprite the depth of
  // the near foothill so units can pass behind the crest and in front of it.
  for (let x = left; x < right; x++) {
    let foot = bottom
    while (foot >= top && !elevation(x, foot)) foot--
    if (foot < top) continue
    const u = x - left
    let previous = ridgeHeight
    let summit = ridgeHeight
    for (let y = top; y <= foot; y++) {
      const h = elevation(x, y)
      if (!h) {
        previous = ridgeHeight
        continue
      }
      if (y % 2 === 0) shadow.box(u + castX(h), y - top + castY(h), 4, 4, shadowInk)
      const dx = (elevation(x + 2, y) - elevation(x - 2, y)) / 4
      const dy = (elevation(x, y + 2) - elevation(x, y - 2)) / 4
      const light = (dx * .88 + dy * .45 + .6) / Math.sqrt(1 + dx * dx + dy * dy)
      const row = ridgeHeight - 1 + y - foot - Math.round(h)
      const from = previous === ridgeHeight ? ridgeHeight - 1 + y - foot : previous
      for (let j = Math.min(row, from); j <= Math.max(row, from); j++) {
        const v = j + foot
        const grit = noise(x / 2, v / 2)
        const seam = noise((x + v * .42) / 5, v / 8)
        const value = 3.6 + light * 3.6 + seam * 1.6 + grit
        const grass = h < 6 + seam * 5 + grit * 3 || (h < 20 && dy > -.35 && seam > .25)
        paint(image, u, j, grass ? tone(turf, value * .62) : tone(rock, value))
      }
      previous = row
      summit = Math.min(summit, row)
      if (y === foot || !elevation(x, y + 1)) {
        const base = ridgeHeight - 1 + y - foot
        for (let j = row + 1; j <= base; j++) {
          const value = 2.8 + light + noise(x / 4, j / 3) * 1.8 + noise(x, j) * .8
          paint(image, u, j, tone(turf, value + (j - base) * .23))
        }
      }
    }
    shadow.oval(u + 3, foot - top + 1, 3, 2, shadowInk)
    paint(image, u, summit, 0x493841)
    columns.push({ x: x + .5, y: foot, u: start + u, width: 1, top: ridgeHeight - 1, height: ridgeHeight })
  }
  brush.ctx.save()
  brush.ctx.globalAlpha = .32
  brush.ctx.drawImage(shadow.canvas, brush.canvas.width / 2 + left, brush.canvas.height / 2 + top)
  brush.ctx.restore()
  strip.ctx.putImageData(image, 0, 0)
  return { canvas: strip.canvas, columns }
}
