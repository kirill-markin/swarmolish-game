import type { Tuft } from './ambient-patches.ts'
import { mix } from '../generation/campaign-base.ts'
import type { Ridge } from '../generation/world-scenery.ts'
import { sculptureCount } from './landscape-layout.ts'
import { worldTileApron } from './atlas-tiles.ts'
import { groveShadow, terrainShadows } from './grove-shadows.ts'
import { rockFaces } from './rock-sprites.ts'
import type { Tree } from './world-understory.ts'
import type { Grain } from './contour.ts'

export type Pages = ReadonlyMap<string, ImageData>
export type Inspection = { trees: Tree[], ridges: Ridge[], pages: Pages }

export function groveKey(tree: Tree, scale: number) {
  return tree.species + '-' + tree.growth + '-' + scale
}

type Projection = { runs: number[], rim?: Float32Array }
const projections = new WeakMap<ImageData, Map<number, Projection>>()

export function paintInspection(image: ImageData, detail: Inspection, left: number, top: number, scale: number) {
  const { width, height } = image
  const { pages, ridges, trees } = detail
  if (!trees.length && !ridges.length) return
  const shade = terrainShadows(image)
  const { depth } = shade
  if (ridges.length) rockFaces(image, shade, pages.get('ridges')!, ridges, left, top, scale)
  const rgba = image.data
  const data = new Uint32Array(rgba.buffer, rgba.byteOffset, width * height)
  // Equal ground depths cannot distinguish two overlapping crowns on one row.
  trees.sort((a, b) => a.y - b.y)
  const owners = scale === 4 && trees.some((tree, i) => i && Math.fround(tree.y) === Math.fround(trees[i - 1].y))
    ? new Uint16Array(width * height) : undefined
  const frames = trees.map(tree => {
    const sheet = pages.get(groveKey(tree, scale))!
    const { data: pixels, width: stride } = sheet
    const source = new Uint32Array(pixels.buffer, pixels.byteOffset, stride * sheet.height)
    const sculpture = tree.species === 'sculpture'
    const columns = sculpture ? sculptureCount : tree.growth ? 3 : 6
    const w = stride / columns, h = sheet.height / (sculpture || tree.growth ? 1 : 5)
    const anchor = h - (tree.height - tree.top) * scale
    const x = Math.round((tree.x - left) * scale), y = Math.round((tree.y - top) * scale)
    const index = tree.growth ? tree.variant % 3 : tree.variant
    const origin = index % columns * w + Math.floor(index / columns) * h * stride
    let shadows = projections.get(sheet)
    if (!shadows) projections.set(sheet, shadows = new Map())
    let shadow = shadows.get(origin)
    if (!shadow) {
      const stone = sculpture || tree.species === 'basalt'
      const { runs, feet } = groveShadow(sheet, origin, w, h, anchor, scale, stone ? 'rock' : 'trunk')
      // Wings and horns beyond the plinth share its ground depth.
      const rim = stone ? Float32Array.from(feet, row => sculpture && !row ? 0 : (row - 1 - anchor) / scale) : undefined
      shadows.set(origin, shadow = { runs, rim })
    }
    shade.stamp(x, y, shadow.runs, 1)
    return { tree, source, pixels, stride, origin, x, y, w, h, anchor, rim: shadow.rim }
  })
  shade.apply()
  for (const [index, { tree, source, pixels, stride, origin, x, y, w, h, anchor, rim }] of frames.entries()) {
    const l = x - w / 2, t = y - anchor
    for (let j = Math.max(0, -t); j < Math.min(h, height - t); j++) {
      const row = origin + j * stride
      for (let i = Math.max(0, -l); i < Math.min(w, width - l); i++) {
        const k = (j + t) * width + i + l
        if (pixels[4 * (row + i) + 3] < 128) continue
        const foot = rim ? tree.y + rim[i] : tree.y
        if (depth[k] > foot) continue
        data[k] = source[row + i]
        depth[k] = foot
        if (owners) owners[k] = index + 1
      }
    }
  }
  return { depth, owners }
}

export function patches(ctx: OffscreenCanvasRenderingContext2D, page: ImageData, left: number, top: number,
  scale: number, cover: Uint8Array, road: Uint8Array, stride: number, seed: number, noise: Grain, tufts: Tuft[]) {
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
        if (scale === 4 && !q && id !== 6) {
          const height = Math.round(k * .83)
          tufts.push({ x: l + k / 2, y: t + height, height, radius: k / 2, hash: n })
        }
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
