import { mix } from '../generation/campaign-base.ts'
import type { Ridge } from '../generation/world-scenery.ts'
import { worldTileApron } from './atlas-tiles.ts'
import { rockFaces } from './rock-sprites.ts'
import type { Tree } from './world-understory.ts'
import type { Grain } from './contour.ts'

export type Pages = ReadonlyMap<string, ImageData>
export type Inspection = { trees: Tree[], ridges: Ridge[], pages: Pages }

export function groveKey(tree: Tree, scale: number) {
  const species = tree.inferno ? 'basalt' : tree.pine ? 'pine' : 'oak'
  return species + '-' + tree.growth + '-' + scale
}

export function paintInspection(canvas: OffscreenCanvas, detail: Inspection, left: number, top: number, scale: number) {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')!
  const { pages, ridges, trees } = detail
  if (!trees.length && !ridges.length) return
  const image = ctx.getImageData(0, 0, width, height)
  const offset = worldTileApron * (1 - 1 / scale)
  left += offset
  top += offset
  const depth = ridges.length ? rockFaces(image, pages.get('ridges')!, ridges, left, top, scale)
    : new Float32Array(width * height).fill(-Infinity)
  const rgba = image.data
  const data = new Uint32Array(rgba.buffer, rgba.byteOffset, width * height)
  const frames = trees.sort((a, b) => a.y - b.y).map(tree => {
    const sheet = pages.get(groveKey(tree, scale))!
    const { data: pixels, width: stride } = sheet
    const source = new Uint32Array(pixels.buffer, pixels.byteOffset, stride * sheet.height)
    const columns = tree.growth ? 3 : 6
    const w = stride / columns, h = sheet.height / (tree.growth ? 1 : 5)
    const anchor = h - (tree.height - tree.top) * scale
    const x = Math.round((tree.x - left) * scale), y = Math.round((tree.y - top) * scale)
    const index = tree.growth ? tree.variant % 3 : tree.variant
    const origin = index % columns * w + Math.floor(index / columns) * h * stride
    return { tree, source, pixels, stride, origin, x, y, w, h, anchor }
  })
  // Inverse projection of the canopy onto the ground. Overlapping crowns cast one shadow.
  if (!frames.length) {
    ctx.putImageData(image, 0, 0)
    return depth
  }
  const shade = new Uint8Array(width * height)
  for (const { tree, stride, pixels, origin, x, y, w, h, anchor } of frames) {
    const r = (tree.pine ? 3 : 4) * scale * (1 + tree.growth * .4)
    for (let v = Math.max(-y, -Math.ceil(w * .09)); v < Math.min(height - y, Math.ceil(h * .31)); v++) {
      for (let u = Math.max(-x, -Math.ceil(w * .44)); u < Math.min(width - x, Math.ceil(w * .42 + h * .38)); u++) {
        const k = (y + v) * width + x + u
        if (depth[k] !== -Infinity) continue
        if (u * u + 4 * v * v <= r * r) shade[k] = 2
        if (shade[k]) continue
        const i = Math.floor(.96 * u - 1.52 * v + w / 2)
        const j = Math.floor(-.56 * u - 3.28 * v + anchor)
        if (i >= 0 && i < w && j >= 0 && j < h && pixels[(origin + j * stride + i) * 4 + 3] >= 128)
          shade[k] = 1
      }
    }
  }
  for (let k = 0; k < shade.length; k++) {
    if (!shade[k]) continue
    const light = shade[k] === 2 ? .54 : .75
    rgba[k * 4] *= light
    rgba[k * 4 + 1] *= light
    rgba[k * 4 + 2] *= light + .12
  }
  for (const { tree, source, pixels, stride, origin, x, y, w, h, anchor } of frames) {
    const l = x - w / 2, t = y - anchor
    for (let j = Math.max(0, -t); j < Math.min(h, height - t); j++) {
      const row = origin + j * stride
      for (let i = Math.max(0, -l); i < Math.min(w, width - l); i++) {
        const k = (j + t) * width + i + l
        if (pixels[4 * (row + i) + 3] < 128 || depth[k] > tree.y) continue
        data[k] = source[row + i]
        depth[k] = tree.y
      }
    }
  }
  ctx.putImageData(image, 0, 0)
  return depth
}

export function patches(ctx: OffscreenCanvasRenderingContext2D, page: ImageData, left: number, top: number,
  scale: number, cover: Uint8Array, road: Uint8Array, stride: number, seed: number, noise: Grain) {
  const { width, height } = ctx.canvas
  const margin = worldTileApron * (1 - 1 / scale)
  const field = ctx.getImageData(0, 0, width, height)
  const target = new Uint32Array(field.data.buffer, field.data.byteOffset, width * height)
  const pixels = page.data, ground = field.data, pageWidth = page.width
  const source = new Uint32Array(pixels.buffer, pixels.byteOffset, page.width * page.height)
  const span = 15
  const material = (x: number, y: number) => {
    const k = (Math.floor(y - top) + margin) * stride + Math.floor(x - left) + margin
    return cover[k] === 1 && !road[k]
  }
  for (let row = Math.floor((top - 8) / span); row <= Math.floor((top + height / scale + 8) / span); row++) {
    for (let col = Math.floor((left - 10) / span); col <= Math.floor((left + width / scale + 10) / span); col++) {
      const hash = mix(seed ^ Math.imul(col, 27644437) ^ Math.imul(row, 3876977))
      const x = col * span + hash % span, y = row * span + (hash >>> 8) % span
      if (x < left - 9 || x > left + width / scale + 6 || y < top - 5 || y > top + height / scale + 8) continue
      const value = noise(x / 19, y / 11)
      if (value < -.21 || !material(x, y)) continue
      for (let q = 0; q <= (hash >>> 13) % 3; q++) {
        const n = mix(hash + q)
        const id = q ? n % 4 : n % 13 === 0 ? 6 : value > .36 ? 4 + n % 2 : n % 4
        const a = x + q * 2.6, b = y + ((n >>> 5) % 5 - 2) * .55
        if (!material(a, b)) continue
        const k = Math.round((q ? 3.8 : 6.6) * scale)
        const l = Math.round((a - left) * scale - k / 2), t = Math.round((b - top) * scale - k * .83)
        for (let j = Math.max(0, -t); j < Math.min(k, height - t); j++) {
          const v = Math.floor((Math.floor(id / 4) + (j + .5) / k) * 12 * scale)
          for (let i = Math.max(0, -l); i < Math.min(k, width - l); i++) {
            const u = Math.floor((id % 4 + (i + .5) / k) * 12 * scale)
            const from = v * pageWidth + u
            if (pixels[from * 4 + 3] < 128) continue
            const at = (t + j) * width + l + i
            if (ground[4 * at + 1] > ground[4 * at]) target[at] = source[from]
          }
        }
      }
    }
  }
  ctx.putImageData(field, 0, 0)
}
