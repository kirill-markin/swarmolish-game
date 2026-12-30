import { closeScale } from './unit-sheet.ts'
import type { MaterialRecipe as Material } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import { shadowInk } from './lighting.ts'
import { pixels, random } from './pixels.ts'
import { breakTop, crack, fragment, paintDamage, stones } from './damage.ts'

export function paintKeep(ctx: OffscreenCanvasRenderingContext2D, u: number, v: number, damageY: number, keep: OffscreenCanvas) {
  ctx.drawImage(keep, u, v, 144, 152)
  const ruined = paintDamage(ctx, keep, u, damageY, [
    tile => {
      crack(tile, 74, 80, 1)
      stones(tile, 62, 131)
    },
    tile => {
      breakTop(tile, 4, [64, 69, 72, 75, 63, 67, 55, 51])
      crack(tile, 36, 87, -1)
      stones(tile, 114, 125)
    },
    tile => {
      breakTop(tile, 44, [46, 51, 60, 53, 65, 57, 55, 62, 48, 47, 54, 59])
      breakTop(tile, 104, [72, 81, 76, 80, 71, 68, 72, 74])
      crack(tile, 85, 100, -1)
    },
  ])
  // Split through the two tower seams so the wings fall independently.
  return [0, 47, 98].map((x, i) => {
    const { canvas, ctx } = pixels(keep.width, keep.height)
    const w = [47, 51, 46][i]
    ctx.drawImage(ruined, x * closeScale, 0, w * closeScale, keep.height, x * closeScale, 0, w * closeScale, keep.height)
    return { image: canvas, delay: [0, 1.5, .5][i], drift: i - 1 }
  })
}

export const collapseFrames = 9

export function collapse(parts: ReturnType<typeof paintKeep>, frame: number, material: Material, race: Race): OffscreenCanvas {
  const { canvas, ctx, box, oval, line } = pixels(144 * closeScale, 152 * closeScale)
  ctx.scale(closeScale, closeScale)
  const rand = random(83)
  const ink = '#392d3e'
  const stone = material === 'wood' ? ['#9f6b49', '#d5a064', '#ac7752', '#8e6050']
    : material === 'stone' ? ['#63647d', '#a0aac4', '#81879e', '#524f67']
      : race === 'demons' ? ['#523b54', '#76556b', '#a47a82', '#61465e'] : ['#89737a', '#b39886', '#d2b798', '#a28b86']
  function brick(x: number, y: number, w: number, h: number) {
    fragment({ box }, x, y, w, material === 'wood' ? Math.min(h, 3) : h, stone[rand(4)])
  }

  oval(76, 118, 56, 23, shadowInk + '66')
  oval(72, 116, 48, 18, '#51414a')
  for (let i = 0; i < 80; i++) {
    const x = rand(100) - 50
    const y = 101 + Math.abs(x) / 5 + rand(24)
    brick(72 + x, y, 4 + rand(7), 3 + rand(4))
  }
  for (const x of [30, 101]) {
    brick(x, 109, 10, 5)
    brick(x + 11, 109, 9, 5)
    brick(x + 3, 103, 10, 5)
    brick(x + 2, 97, 7, 5)
  }
  for (let i = 0; i < 16; i++) {
    const x = 56 + rand(31), y = 106 + rand(17)
    fragment({ box }, x, y, 7, 3, '#5164a2')
  }
  line(44, 125, 68, 109, ink, 3)
  line(44, 125, 68, 109, '#b57539', 1)
  oval(69, 109, 2, 2, '#ffcb44')
  for (let i = 0; i < 19; i++) {
    const y = 111 + Math.round(i / 2)
    box(66 + i, y, 1, 9 - i % 4, '#741e38')
    box(66 + i, y, 1, 5, '#df3837')
    box(66 + i, y, 1, 1, '#ff8552')
  }
  for (let i = 0; i < 14; i++) brick(16 + rand(107), 128 + rand(12), 3 + rand(5), 2 + rand(3))
  if (frame === collapseFrames - 1) return canvas

  for (const { image, delay, drift } of parts) {
    const drop = Math.round(7 * Math.max(0, frame + 1 - delay) ** 2)
    const height = 140 - drop
    if (height <= 0) continue
    const shift = Math.round(drift * drop / 9)
    ctx.drawImage(image, 0, 0, image.width, height * closeScale, shift, drop, 144, height)
  }
  const t = frame / (collapseFrames - 1)
  ctx.globalAlpha = Math.min(1, (1 - t) * 2)
  for (let i = 0; i < 21; i++) {
    const x = 72 + (rand(100) - 50) * (0.8 + t * 0.5)
    const y = 129 - rand(18) - t * (15 + rand(31))
    const r = Math.round((8 + rand(10)) * Math.sin(Math.PI * (t + 0.1)))
    oval(x, y, r, r, '#a47150')
    oval(x, y - 2, r, r - 1, '#e1ae6d')
    oval(x - 1, y - 4, r - 2, r - 3, frame < 3 ? '#ffec9b' : '#f6d79d')
  }
  for (let i = 0; i < 26; i++) {
    const x = 72 + (rand(130) - 65) * (0.35 + t)
    const y = 106 + 30 * t - (32 + rand(60)) * 4 * t * (1 - t)
    brick(x, y, 3 + rand(5), 3 + rand(3))
  }
  return canvas
}
