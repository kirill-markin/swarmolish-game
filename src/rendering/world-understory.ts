import baked from '../generated/grove-shadows.json' with { type: 'json' }
import basalt from '../generated/basalt-depth.json' with { type: 'json' }
import { contactOffset } from './contact-profile.ts'
import type { TerrainShadows } from './grove-shadows.ts'
import { mix } from '../generation/campaign-base.ts'
import { paint, type Grain } from './contour.ts'
import { districtStep } from './atlas-tiles.ts'
import type { GroveKind, treeFrame } from './landscape.ts'

export const treeShadows: Record<string, number[]> = baked

export type Tree = ReturnType<typeof treeFrame> & { x: number, y: number, species: GroveKind, variant: number, growth: number }

const profiles: Record<string, number[]> = basalt
const rims = new Map<string, Float32Array>()

function stoneRimDepth(tree: Tree) {
  const key = tree.v + ',' + tree.u
  const cached = rims.get(key)
  if (cached) return cached
  const profile = profiles[key]
  const rim = new Float32Array(tree.width)
  for (let i = 0; i < tree.width; i++) rim[i] = contactOffset(profile, i + .5)
  rims.set(key, rim)
  return rim
}

// Scale the canopy at map scale without moving the trunk. At ground level the
// battle renderer takes over the same sprite so that troops can walk behind it.
export function paintTrees(image: ImageData, trees: Tree[], sheet: ImageData | undefined,
  shade: TerrainShadows, left: number, top: number, step: number, scale: number) {
  const { width, height, data } = image
  const factor = scale / step
  for (const tree of trees) {
    const x = Math.round((tree.x - left) / step), y = Math.round((tree.y - top) / step)
    shade.stamp(x, y, treeShadows[tree.v + ',' + tree.u], factor)
  }
  shade.apply()
  const { depth } = shade
  if (!sheet || !trees.length) return
  const source = new Uint32Array(sheet.data.buffer, sheet.data.byteOffset, sheet.data.length / 4)
  const target = new Uint32Array(data.buffer, data.byteOffset, data.length / 4)
  for (const tree of trees.sort((a, b) => a.y - b.y)) {
    const rim = tree.species === 'basalt' || tree.species === 'sculpture' ? stoneRimDepth(tree) : undefined
    const x = Math.round((tree.x - left) / step), y = Math.round((tree.y - top) / step)
    const w = Math.round(tree.width * factor), h = Math.round(tree.height * factor)
    const l = x - Math.round(w / 2), t = y - Math.round(tree.top * factor)
    for (let j = Math.max(0, -t); j < Math.min(height - t, h); j++) {
      const row = (tree.v + Math.floor((j + .5) * tree.height / h)) * sheet.width + tree.u
      for (let i = Math.max(0, -l); i < Math.min(width - l, w); i++) {
        const col = Math.floor((i + .5) * tree.width / w)
        const from = row + col
        if (!sheet.data[4 * from + 3]) continue
        const k = (j + t) * width + i + l
        const foot = rim ? tree.y + rim[col] : tree.y
        if (depth[k] > foot) continue
        target[k] = source[from]
        depth[k] = foot
      }
    }
  }
}

export const verge = 4

// A patch belongs to a world cell, even where it straddles the edge of a tile.
export function paintDetails(image: ImageData, cover: Uint8Array, left: number, top: number, step: number, seed: number, noise: Grain) {
  const { width, height } = image
  const dot = (x: number, y: number, color: number) => {
    if (x >= 0 && x < width && y >= 0 && y < height && cover[y * width + x]) paint(image, x, y, color)
  }
  for (let row = Math.floor(top / 14) - 1; row <= Math.floor((top + height * step) / 14) + 1; row++) {
    for (let col = Math.floor(left / 14) - 1; col <= Math.floor((left + width * step) / 14) + 1; col++) {
      const s = mix(seed ^ Math.imul(col, 27644437) ^ Math.imul(row, 3876977))
      const x = Math.floor((col * 14 + s % 14 - left) / step)
      const y = Math.floor((row * 14 + (s >>> 7) % 14 - top) / step)
      if (x < -6 || y < -4 || x >= width + 6 || y >= height + 6) continue
      const material = cover[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]
      const roadside = material & verge
      const ground = material & ~verge
      if (!ground || step > 1 && s % (step === districtStep ? 9 : 3)) continue
      const density = noise((left + x * step) / 52, (top + y * step) / 34)
      if (ground === 2 || ground === 3 || roadside && s % 3 === 1) {
        if (!roadside && (density < .17 || (s >>> 15) % 4)) continue
        const dark = ground === 2 ? 0x6a3640 : 0x746044
        const lit = ground === 2 ? 0xb1624c : 0xc3a574
        if (step === districtStep) {
          dot(x, y, dark)
          dot(x - 1, y - 1, lit)
          continue
        }
        const count = 1 + (s >>> 6) % 3
        for (let j = 0; j < count; j++) {
          const a = x + ((s >>> (16 + j * 3)) & 7) - 4, b = y + ((s >>> (10 + j * 2)) & 3)
          dot(a - 1, b, dark)
          dot(a, b, dark)
          dot(a + 1, b, dark)
          dot(a - 1, b - 1, lit)
          dot(a, b - 1, lit)
        }
      } else {
        if (!roadside && (density < .03 || s % 3 === 1)) continue
        if (step === districtStep) {
          dot(x, y, 0x629136)
          dot(x, y - 1, s % 13 === 0 ? 0xfff4cd : 0xbadb62)
          continue
        }
        for (let i = -1; i <= 1; i++) {
          const a = x + i * (2 + (s >>> 9) % 3), b = y + ((s >>> (16 + 2 * i)) & 3)
          dot(a, b + 1, 0x629136)
          dot(a, b, 0x5c893a)
          dot(a + i, b - 1, 0x6da63c)
          if ((s >>> (19 + i)) & 1) dot(a + i, b - 2, 0x699e37)
          dot(a + 1, b, 0xbadb62)
          if (s % 13 === 0) {
            const petal = [0xfff4cd, 0xffd24a, 0xff9979, 0xfffbe4][s >>> 30]
            dot(a, b - 3, petal)
            for (let j = -1; j <= 1; j++) dot(a + j, b - 2, petal)
          }
        }
      }
    }
  }
}
