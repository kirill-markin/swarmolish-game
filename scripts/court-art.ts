import type { Prop } from '../src/generation/neighborhood.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'

// Preserve the dark contours and pale stripes. Change dyed cloth, roof tiles and cargo
// independently of the timber. Relight mirrored faces from the upper left.
export function dressProp(source: OffscreenCanvas, kind: Prop['kind'], variant: number) {
  if (!variant) return source
  const { width, height } = source
  const { canvas, ctx } = pixels(width, height)
  const flip = variant % 2
  if (flip) ctx.setTransform(-1, 0, 0, 1, width, 0)
  ctx.drawImage(source, 0, 0)
  const frame = ctx.getImageData(0, 0, width, height)
  const data = frame.data
  const [red, green, blue] = [[1, 1, 1], [1.48, .71, .48], [.48, 1.15, 1.07], [1.43, 1.09, .43]][variant]
  const produce = [[1, 1, 1], [.8, 1.38, .48], [1.32, .76, 1.44], [1.96, 1.31, .35]][variant]
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const x = (i / 4 % width) / width, y = Math.floor(i / 4 / width) / closeScale
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const value = (r * .3 + g * .55 + b * .15)
    const dye = kind === 'stall' ? y < 17 + (flip ? x : 1 - x) * 13 && (b >= r || r > g * 1.48)
      : kind === 'well' ? y < 15 : kind === 'cart' ? y < 21 && x > .2 && x < .8
      : kind === 'planter' ? r > 165 && g < 130
      : kind === 'bench' || kind === 'crate' ? b > r * 1.25 && b > g || r > 200 && g < 105 && b < 70
      : kind === 'lamp' && (b > r || r > 200)
    const light = flip ? 1 + (.5 - x) * .55 : 1
    const across = flip ? 1 - x : x
    if (kind === 'stall' && across > .45 && across < .8 && y > 24 - (across - .45) * 11 && y < 28 - (across - .45) * 11 && r > 90 && r > g * 1.85 && g > b * 1.2) {
      for (let c = 0; c < 3; c++) data[i + c] = value * produce[c] * light
      continue
    }
    const strength = dye && value > 43 && value < 214 ? .86 : 0
    data[i] = light * (r * (1 - strength) + value * red * strength)
    data[i + 1] = light * (g * (1 - strength) + value * green * strength) * (variant === 2 ? .93 : 1)
    data[i + 2] = light * (b * (1 - strength) + value * blue * strength) * (variant === 3 ? 1.24 : 1)
  }
  ctx.putImageData(frame, 0, 0)
  return canvas
}
