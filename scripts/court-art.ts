import type { Race } from '../src/content/races.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { propWidth, propHeight, propTop, type PaintedProp } from '../src/rendering/prop-layout.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'

// Use the same ground axes as the projected supports in prop-ground.
export function gardenArt(kind: 'crate' | 'planter' | 'bench', race: Race) {
  const scale = closeScale
  const { canvas, box } = pixels(propWidth * scale, propHeight * scale)
  const ash = race === 'demons'
  const wood = ash ? ['#332330', '#60363a', '#8e5040', '#c57b50', '#e3a358']
    : ['#412932', '#72402d', '#a0653e', '#d99956', '#f4cd83']
  function plank(u: number, v: number, a: number, b: number, z: number, h: number) {
    for (let column = 0; column < (a + b) * scale; column++) {
      const t = (column + .5) / scale
      const x = (propWidth / 2 + u + v) * scale + column
      const y = propTop + (v - u) / 2 - z
      const top = Math.round((y - h + Math.abs(t - a) / 2 - a / 2) * scale)
      const foot = Math.round((y + b / 2 - Math.abs(t - b) / 2) * scale)
      const edge = foot - h * scale
      box(x, top, 1, foot - top, wood[0])
      if (column < 2 || column >= (a + b) * scale - 2) continue
      box(x, top + 2, 1, Math.max(0, edge - top - 2), wood[3])
      box(x, edge, 1, 2, wood[4])
      box(x, edge + 2, 1, h * scale - 4, wood[t < b ? 2 : 1])
      if (column % 13 < 2) box(x, edge + 2, 1, h * scale - 4, wood[t < b ? 3 : 2])
    }
  }
  if (kind === 'bench') {
    for (const u of [-8, 6]) plank(u, -2, 2, 4, 0, 5)
    for (const v of [-3, 0]) plank(-10, v, 20, 3, 5, 2)
  } else if (kind === 'crate') {
    for (let i = 0; i < 3; i++) plank(-5, -5, 10, 10, i * 3, 3)
    for (const u of [-5, 3]) plank(u, -5, 2, 10, 9, 1.5)
  } else {
    plank(-7, -3, 14, 6, 0, 4)
    plank(-8, -4, 16, 8, 4, 1.5)
    for (let i = 0; i < 23; i++) {
      const x = (propWidth / 2 - 7) * scale + i * 2.5
      const y = (propTop - 6) * scale + 14 - Math.round(i * 1.25) + i * 7 % 11 - 5
      box(x - 3, y - 9, 9, 10, ash ? '#592936' : '#355330')
      box(x - 1, y - 11, 6, 7, ash ? '#b5462c' : '#89a738')
      if (i % 3 === 1) {
        box(x - 2, y - 15, 8, 7, ash ? '#ff7635' : '#d4394d')
        box(x, y - 16, 4, 4, '#ffe58c')
      }
    }
  }
  return canvas
}

// Preserve the dark contours and pale stripes. Change dyed cloth, roof tiles and cargo
// independently of the timber. Relight mirrored faces from the upper left.
export function dressProp(source: OffscreenCanvas, kind: PaintedProp | 'crate' | 'planter' | 'bench', variant: number) {
  if (!variant) return source
  const { width, height } = source
  const { canvas, ctx } = pixels(width, height)
  const flip = variant % 2
  if (flip) ctx.setTransform(-1, 0, 0, 1, width, 0)
  ctx.drawImage(source, 0, 0)
  const frame = ctx.getImageData(0, 0, width, height)
  const data = frame.data
  const [red, green, blue] = [[1, 1, 1], [1.48, .71, .48], [.48, 1.15, 1.07], [1.43, 1.09, .43]][variant]
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const x = (i / 4 % width) / width, y = Math.floor(i / 4 / width) / closeScale
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const value = (r * .3 + g * .55 + b * .15)
    const dye = kind === 'stall' ? y < 17 + (flip ? x : 1 - x) * 13 && (b >= r || r > g * 1.48)
      : kind === 'well' ? y < 15 : kind === 'cart' ? y < 21 && x > .2 && x < .8
      : kind === 'planter' ? r > 165 && g < 130 : kind === 'lamp' && (b > r || r > 200)
    const light = flip ? 1 + (.5 - x) * .55 : 1
    const strength = dye && value > 43 && value < 214 ? .86 : 0
    data[i] = light * (r * (1 - strength) + value * red * strength)
    data[i + 1] = light * (g * (1 - strength) + value * green * strength) * (variant === 2 ? .93 : 1)
    data[i + 2] = light * (b * (1 - strength) + value * blue * strength) * (variant === 3 ? 1.24 : 1)
  }
  ctx.putImageData(frame, 0, 0)
  return canvas
}
