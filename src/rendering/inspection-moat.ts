import { moatTimbers, shadeMoat } from './bridge-art.ts'
import { contactRuns, supportRows } from './contact.ts'
import { settlementMoat } from '../city-moat.ts'
import { fortPoint, type Moat } from '../fort.ts'
import { beltInView, bridgePosts, paintBelt } from './belt-moat.ts'
import { projection } from '../world-core.ts'
import type { Grain } from './contour.ts'
import { waterColor } from './relief.ts'
import type { Level } from '../world.ts'

export function moatInView(level: Level, left: number, top: number, width: number, height: number) {
  const { fort } = level
  if (!fort?.moat) return
  const moat = settlementMoat(fort, level.buildings[fort.keep], level.cityWall)!
  const { origin } = level.terrain!.world!
  if (moat.belt && beltInView(moat.belt, left - origin.x, top - Math.round(origin.y * projection), width, height)) return moat
  const dx = origin.x + moat.center.x - left, dy = Math.round(origin.y * projection) + moat.center.y * projection - top
  const { geometry } = moat
  const rx = geometry.outerBank / (geometry.diagonal ? geometry.scaleX : 1) + 10
  const ry = geometry.outerBank * projection / (geometry.diagonal ? geometry.scaleY : 1) + 12
  if (dx >= -rx && dx <= width + rx && dy >= -ry && dy <= height + ry) return moat
}

const stakeShadows = new WeakMap<ImageData, ReturnType<typeof contactRuns>>()

export function closeMoat(ctx: OffscreenCanvasRenderingContext2D, moat: Moat, cx: number, cy: number,
  scale: number, noise: Grain, liquid: typeof waterColor, stake: ImageData) {
  if (moat.inner) closeMoat(ctx, moat.inner, cx, cy, scale, noise, liquid, stake)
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
  const timber = moatTimbers(across)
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
      paint(i, j, timber(u, v))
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
      paint(i, j, glint > .78 && liquid === waterColor ? 0xc9f6d2 : liquid(x, y, depth * 1.4, 1, noise))
      if (edge > (u < 0 ? -3 : -6) && dist >= 0) shadeMoat(image, i, j, edge)
    }
  }
  const { width: w, height: h, data: pixels } = stake
  let shadow = stakeShadows.get(stake)
  if (!shadow) {
    shadow = contactRuns(supportRows(stake, 0, 0, w, h), scale, () => true)
    stakeShadows.set(stake, shadow)
  }
  if (moat.belt) paintBelt(image, moat.belt, cx, cy, scale, noise, liquid)
  for (const p of bridgePosts(moat)) {
    const x = Math.round((cx + p.x - 4) * scale), y = Math.round((cy + p.y * projection - 9) * scale)
    for (const [col, row, length, strength] of shadow) {
      const j = y + row
      if (j < 0 || j >= height) continue
      for (let i = Math.max(0, x + col); i < Math.min(width, x + col + length); i++) {
        const at = (j * width + i) * 4
        data[at] += (41 - data[at]) * strength / 4
        data[at + 1] += (34 - data[at + 1]) * strength / 4
        data[at + 2] += (60 - data[at + 2]) * strength / 4
      }
    }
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
