import { mix } from '../generation/campaign-base.ts'
import { squareKind } from '../generation/settlement-squares.ts'
import { projection, type Level } from '../world.ts'
import { worldTileApron } from './atlas-tiles.ts'
import { pixels } from './pixels.ts'

const marble = [0xe3ceaa, 0xdbc49f, 0xd4bc97, 0xe9d7bb]
const basalt = [0x40293d, 0x482d42, 0x352539, 0x3a2637]
const gold = [0xb66731, 0xd78f32, 0xefaf3e, 0xffda73]
const magma = [0xb33826, 0xf45723, 0xff8024, 0xffca4e]

function inlay(x: number, y: number, r: number, hell: boolean, step: number) {
  const u = (x + y) * Math.SQRT1_2, v = Math.abs(x - y) * Math.SQRT1_2
  const hash = mix(Math.floor(u / 6) * 347 + Math.floor(v / 6))
  const joint = step < 1 && Math.min(u % 6, v % 6) < .44
  const stone = (hell ? basalt : marble)[hash & 3]
  const metal = (hell ? magma : gold)[joint ? 0 : (hash % 3) + 1]
  const seam = hell ? 0x271c31 : 0x9b7856
  if (r > 93 || Math.abs(r - 73) < 1.5) return seam
  if (r > 89 || r > 69 && r < 72) return metal

  // Reflect the same spoke across both axes and diagonals.
  const along = Math.max(x, y, u)
  const across = Math.min(x, y, v)
  if (r > 73) {
    const gem = Math.abs(along - 81) + across * .66
    if (gem < 5) return hell ? metal : joint ? 0x143457 : 0x39788f
    const vein = hell ? Math.abs((r % 9) - 4.5) * 1.4 : 0
    if (gem < 7 || Math.abs(across - 19 - vein) < 1.6) return metal
    return hell ? 0x251e30 : 0x344961
  }
  if (hell) {
    const eye = x + 1.6 * y
    if (eye < 45) return x * 4 + y < 22 ? 0x1d1929 : eye < 34 ? metal : 0x952833
    const rune = Math.min(across, Math.abs(across + Math.abs(along - 52) - 10))
    if (r > 35 && rune < 3) return rune < 1.6 ? metal : 0xad3627
  } else {
    if (along + across * 2.4 < 17) return joint ? 0xf2bc59 : 0xffe893
    if (r < 24 || r > 27 && r < 31) return metal
    if (r < 33) return seam
    const spoke = Math.min(along + across * 3, along * 1.18 + Math.abs(across - along * .414) * 3)
    if (spoke < 70) return spoke < 64 ? metal : seam
  }
  return joint ? seam : stone
}

function pillar(x: number, y: number, hell: boolean) {
  const w = Math.abs(x)
  const foot = y + 5 - w * .5
  if (w >= 10 || foot < 0) return
  if (y <= 7 - w * .5) {
    if (foot < 1) return hell ? 0x1d1429 : 0x67525a
    if (foot >= 2 && (w >= 7 || y < 1)) return hell ? 0x633942 : 0xe9d299
    return hell ? x < 0 ? 0x492c42 : 0x271c30 : x < 0 ? 0xc98d46 : 0x965839
  }
  if (hell) {
    const edge = Math.min(7 - y * .065, (39 - y) * .38)
    if (w >= edge) return
    const fissure = Math.abs(w + Math.abs(y - 18) * .39 - 3)
    if (fissure < 1 || w < .7 && y < 22) return fissure < .5 ? 0xffb038 : 0xe04a27
    if (y < 10 - w * .5) return x < 0 ? 0x563242 : 0x351e2c
    return x < -edge * .75 ? 0x975151 : x < 0 ? 0x523247 : 0x251c30
  }
  const cap = y + w * .5
  if (w < 9 && cap < 36 && y > 22 + w * .5) {
    if (y < 25 + w * .5) return x < 0 ? 0xaf7739 : 0x74433e
    if (cap < 32 && y > 29 + w * .5) return 0x4f7b88
    if (y > 27 + w * .5) return 0xffe6a1
    return x < 0 ? 0xe8a13c : 0xb57132
  }
  if (w < 6 && y < 28) {
    if (y < 8 || y > 21) return x < 0 ? 0xe8ac46 : 0xbd7631
    if (y > 18 + w * .5 || w > 2.5 && w < 3.5) return x < 1 ? 0xb9a391 : 0x8e7c7b
    return x < -3 ? 0xffedc4 : x < 2 ? 0xead6ac : 0xada0a0
  }
}

const shadow = 0x281a38
function stampArt(width: number, height: number, step: number, sample: (x: number, y: number) => number | undefined) {
  const { canvas, ctx } = pixels(width / step, height / step)
  const image = ctx.createImageData(canvas.width, canvas.height)
  const { data } = image
  for (let k = 0, j = 0; j < height / step; j++) for (let i = 0; i < width / step; i++, k += 4) {
    const color = sample((i + .5) * step, (j + .5) * step)
    if (color === undefined) continue
    data[k] = color >> 16
    data[k + 1] = color >> 8 & 255
    data[k + 2] = color & 255
    data[k + 3] = color === shadow ? 92 : 255
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

const stamps = new Map<string, { floor: OffscreenCanvas, post: OffscreenCanvas }>()

function ornament(race: Level['race'], step: number) {
  const key = race + step
  const cached = stamps.get(key)
  if (cached) return cached
  const hell = race === 'demons'
  const floor = stampArt(96, 48, step, (x, row) => {
    const y = row / projection, r = Math.sqrt(x * x + y * y)
    if (r < 96) return inlay(x, y, r, hell, step)
  })
  const post = stampArt(40, 56, step, (col, row) => {
    const x = col - 12, y = 40 - row
    const cast = Math.abs(x + y * 2) < 10 && Math.abs(x - y * 2 - 16) < 17
    return pillar(x, y, hell) ?? (cast ? shadow : undefined)
  })
  const stamp = { floor, post }
  stamps.set(key, stamp)
  return stamp
}

export function paintSanctums(canvas: OffscreenCanvas, levels: readonly Level[], left: number, top: number, step: number,
  depth: Float32Array, stride: number) {
  const pitch = Math.max(1, step)
  const margin = worldTileApron * (pitch - step)
  for (const level of levels) {
    if (!level.cityWall?.bastion) continue
    for (const square of level.terrain!.streets ?? []) {
      if (squareKind(square) !== 'sanctum') continue
      const { a, b } = square
      const { origin } = level.terrain!.world!
      const x = origin.x + (a.x + b.x) / 2 - left, y = (origin.y + (a.y + b.y) / 2) * projection - top
      if (x < -132 || y < -52 || x > stride * pitch + 132 || y > depth.length / stride * pitch + 68) continue
      const hell = level.race === 'demons'
      const stamp = ornament(level.race, step)
      const ctx = canvas.getContext('2d')!
      ctx.save()
      ctx.translate(Math.round((x - margin) / step), Math.round((y - margin) / step))
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
        ctx.scale(dx, dy)
        ctx.drawImage(stamp.floor, 0, 0)
        ctx.scale(dx, dy)
        const px = dx * 100, py = dy * 24
        ctx.drawImage(stamp.post, (px - 12) / step, (py - 40) / step)
        // Close terrain still shares the native depth grid with moving troops.
        const col = Math.round((x + px) / pitch), row = Math.round((y + py) / pitch)
        for (let j = Math.max(0, row - 40 / pitch); j < Math.min(depth.length / stride, row + 6 / pitch); j++) {
          for (let i = Math.max(0, col - 12 / pitch); i < Math.min(stride, col + 12 / pitch); i++) {
            if (pillar((i + .5 - col) * pitch, (row - j - .5) * pitch, hell) !== undefined)
              depth[j * stride + i] = Math.round(top + y + py)
          }
        }
      }
      ctx.restore()
    }
  }
}
