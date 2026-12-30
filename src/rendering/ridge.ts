import { biomeFor } from '../content/biomes.ts'
import { ground } from '../content/ground.ts'
import { ridgeHeight } from './landscape-layout.ts'
import { basaltRim } from './inferno.ts'
import type { Level } from '../world.ts'
import { contour } from '../contour.ts'
import { paint, tone, type Grain } from './contour.ts'
import { contactInk, contactStrip } from './contact.ts'
import { castX, castY, shadowInk } from './lighting.ts'
import { pixels } from './pixels.ts'
import { basalt, granite } from './rock.ts'

const maxRise = 84
const ridgePalettes = {
  sandstone: { rock: granite, turf: [0x414832, 0x596331, 0x718237, 0x879a3c, 0xa2b647, 0xc3ca57] },
  basalt: { rock: basalt, turf: basaltRim },
}

export function ridge(level: Level, brush: ReturnType<typeof pixels>, noise: Grain, start: number) {
  const { left, right, top, bottom, depth } = contour(level, [ground.mountain])
  if (right < left) return
  const { rock, turf } = ridgePalettes[biomeFor(level.biome).battleArt.relief]
  const strip = pixels(right - left, ridgeHeight)
  const image = strip.ctx.createImageData(strip.canvas.width, ridgeHeight)
  const feet = new Int32Array(strip.canvas.width)
  const pad = 3
  const shadow = pixels(right - left + pad + castX(maxRise) + 4, bottom - top + pad + castY(maxRise) + 4)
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
  for (let x = left; x < right; x++) {
    const u = x - left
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
      if (y % 2 === 0) shadow.box(pad + u + castX(h), pad + y - top + castY(h), 4, 4, shadowInk)
      const dx = (elevation(x + 3, y) - elevation(x - 3, y)) / 6
      const dy = (elevation(x, y + 3) - elevation(x, y - 3)) / 6
      const light = (dx * .88 + dy * .45 + .5) / Math.hypot(dx, dy, 1)
      const row = ridgeHeight - 1 + y - foot - Math.round(h)
      const from = previous === ridgeHeight ? ridgeHeight - 1 + y - foot : previous
      for (let j = Math.min(row, from); j <= Math.max(row, from); j++) {
        const v = j + foot
        const seam = noise((x + v * .62) / 8, v / 13)
        const grains = noise((x + v * .55) / 3.2, v / 4.3)
        const value = 3 + light * 3 + seam * 1.25 + grains * .45
        const grass = h < 6 + seam * 5 || (h < 17 && dy > -.35 && seam > .35)
        paint(image, u, j, grass ? tone(turf, value * .7) : tone(rock, value))
      }
      previous = row
      summit = Math.min(summit, row)
      if (y === foot || elevation(x, y + 1) <= 0) {
        const base = ridgeHeight - 1 + y - foot
        for (let j = row + 1; j <= base; j++) {
          const value = 2.7 + light + noise(x / 6, (j + foot) / 6) * 1.8
          paint(image, u, j, tone(turf, value + (j - base) * .23))
        }
      }
    }
    feet[u] = foot - top + 1
    paint(image, u, summit, rock[1])
    columns.push({ x: x + .5, y: foot, u: start + u, width: 1, top: ridgeHeight - 1, height: ridgeHeight })
  }
  shadow.ctx.globalCompositeOperation = 'source-in'
  shadow.box(0, 0, shadow.canvas.width, shadow.canvas.height, shadowInk + '52')
  shadow.ctx.globalCompositeOperation = 'source-over'
  contactStrip(shadow.ctx, feet, pad, pad, { thickness: 2, ink: contactInk }, () => true)
  brush.ctx.drawImage(shadow.canvas, brush.canvas.width / 2 + left - pad, brush.canvas.height / 2 + top - pad)
  strip.ctx.putImageData(image, 0, 0)
  return { canvas: strip.canvas, columns }
}
