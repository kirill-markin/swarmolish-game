import { moatGeometry, fortPoint, worldPoint, type Moat } from '../fort.ts'
import { projection } from '../world-core.ts'
import type { Grain } from './contour.ts'
import { waterColor } from './relief.ts'
import type { Level } from '../world.ts'

export function moatInView(level: Level, left: number, top: number, width: number, height: number) {
  const { fort } = level
  if (!fort?.moat) return
  const moat = moatGeometry(fort, level.buildings[fort.keep])!
  const { origin } = level.terrain!.world!
  const dx = origin.x + moat.center.x - left, dy = Math.round(origin.y * projection) + moat.center.y * projection - top
  const { geometry } = moat
  const rx = geometry.outerBank / (geometry.diagonal ? geometry.scaleX : 1) + 10
  const ry = geometry.outerBank * projection / (geometry.diagonal ? geometry.scaleY : 1) + 12
  if (dx >= -rx && dx <= width + rx && dy >= -ry && dy <= height + ry) return moat
}

export function closeMoat(ctx: OffscreenCanvasRenderingContext2D, moat: Moat, cx: number, cy: number,
  scale: number, noise: Grain, liquid: typeof waterColor, stake: ImageData) {
  const { center, geometry, deck } = moat
  const { outerBank, innerBank, diagonal } = geometry
  const { width, height } = ctx.canvas
  const flip = deck.bottom - deck.top > deck.right - deck.left
  const radius = diagonal ? 17 : 5
  const image = ctx.getImageData(0, 0, width, height)
  const data = image.data
  function paint(i: number, j: number, color: number) {
    const k = 4 * (j * width + i)
    data[k] = color >> 16
    data[k + 1] = color >> 8 & 255
    data[k + 2] = color & 255
  }
  const channels = [...moat.water, deck]
  const across = (flip ? deck.bottom - deck.top : deck.right - deck.left)
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const x = i / scale - cx, y = j / scale - cy
    const f = fortPoint(center, x, y / projection, geometry)
    const a = Math.abs(f.x - center.x), b = Math.abs(f.y - center.y)
    const extent = Math.max(a, b)
    if (extent > outerBank + 3 || extent < innerBank - 3) continue
    const u = flip ? f.y - deck.top : f.x - deck.left
    const v = flip ? f.x - deck.left : f.y - deck.top
    const edge = Math.min(u, across - u)
    const dist = Math.min(v, outerBank - innerBank - v)
    if (edge >= -1 && dist >= -3) {
      const board = (v + 3) / 5, seam = board % 1
      const grain = noise(u / 6, v * 2)
      let color = edge < -.3 || seam < .055 ? 0x472836 : edge < 3 ? 0x7d4230 : edge < 4.2 ? 0xf9bc58
        : seam < .15 ? 0xf4b95d : grain > .5 ? 0xd98b46 : grain < -.45 ? 0x8c4a31 : Math.floor(board) % 2 ? 0xb46a38 : 0xc57942
      if (Math.abs(edge - 6) < .7 && Math.abs(seam - .5) < .12) color = seam < .49 ? 0xffe6aa : 0x502935
      paint(i, j, color)
      continue
    }
    const corner = Math.min(a, b) > outerBank - radius
      ? radius - Math.hypot(a - outerBank + radius, b - outerBank + radius) : Infinity
    const depth = Math.min(extent - innerBank, outerBank - extent, corner)
    let wet = depth
    if (moat.water.length < 5) {
      // Older partial moats leave one side open.
      let edge = -Infinity
      for (const rect of channels) edge = Math.max(edge,
        Math.min(f.x - rect.left, rect.right - f.x, f.y - rect.top, rect.bottom - f.y))
      wet = Math.min(edge, corner)
    }
    if (wet < -3) continue
    const axis = a > b ? f.y : f.x
    if (wet < 0) {
      const seam = axis - 6 * Math.floor(axis / 6)
      paint(i, j, seam < .4 || wet > -.66 ? 0x5c4640 : wet < -2.35 ? 0xebbc7c :
        noise(f.x / 3, f.y) > .15 ? 0xa9754d : 0xc58b59)
    } else {
      const glint = noise(x / 2, y * 2)
      paint(i, j, edge > -3 && dist >= 0 ? 0x295a69 :
        glint > .78 && liquid === waterColor ? 0xc9f6d2 : liquid(x, y, depth * 1.4, 1, noise))
    }
  }
  const { width: w, height: h, data: pixels } = stake
  for (const u of [deck.left, deck.right]) for (const v of [deck.top, deck.bottom]) {
    const p = worldPoint(center, u, v, geometry)
    const x = Math.round((cx + p.x - 4) * scale), y = Math.round((cy + p.y * projection - 9) * scale)
    for (let j = Math.max(0, -y); j < Math.min(h, height - y); j++)
      for (let i = Math.max(0, -x); i < Math.min(w, width - x); i++) {
        const k = (j * w + i) * 4
        if (pixels[k + 3] < 128) continue
        const at = ((j + y) * width + x + i) * 4
        data.set(pixels.subarray(k, k + 4), at)
      }
  }
  ctx.putImageData(image, 0, 0)
}
