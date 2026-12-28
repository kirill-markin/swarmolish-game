import { mix } from '../generation/campaign-base.ts'
import { paint, type Grain } from './contour.ts'
import { basaltRow, treeTile } from './landscape.ts'

type Tree = { x: number, y: number, u: number, v: number }

// Scale the canopy at map scale without moving the trunk. At ground level the
// battle renderer takes over the same sprite so that troops can walk behind it.
export function paintTrees(image: ImageData, trees: Tree[], sheet: ImageData | undefined,
  depth: Float32Array, left: number, top: number, step: number, scale: number) {
  const { width, height, data } = image
  const factor = scale / step
  const w = Math.round(treeTile.width * factor), h = Math.round(treeTile.height * factor)
  for (const tree of trees.sort((a, b) => a.y - b.y)) {
    const x = Math.round((tree.x - left) / step), y = Math.round((tree.y - top) / step)
    const spire = tree.v === basaltRow
    const rx = Math.round((spire ? 11 : 14) * factor), ry = Math.max(1, Math.round((spire ? 4 : 6) * factor))
    for (let j = -ry; j <= ry; j++) {
      const row = y + j + Math.round((spire ? 1 : 3) * factor)
      if (row < 0 || row >= height) continue
      const center = x + Math.round((spire ? 3 : 5) * factor)
      const dx = Math.round(rx * Math.sqrt(1 - (j / ry) ** 2))
      for (let i = Math.max(0, center - dx); i < Math.min(width, center + dx); i++) {
        const k = row * width + i
        if (depth[k] > tree.y) continue
        data[4 * k] *= .73
        data[4 * k + 1] *= .76
        data[4 * k + 2] *= .85
      }
    }
    if (!sheet) continue
    const l = x - Math.round(w / 2), t = y - Math.round(treeTile.top * factor)
    for (let j = Math.max(0, -t); j < Math.min(height - t, h); j++) {
      const row = (tree.v + Math.floor((j + .5) * treeTile.height / h)) * sheet.width + tree.u
      for (let i = Math.max(0, -l); i < Math.min(width - l, w); i++) {
        const from = (row + Math.floor((i + .5) * treeTile.width / w)) * 4
        const k = (j + t) * width + i + l
        if (!sheet.data[from + 3] || depth[k] > tree.y) continue
        for (let c = 0; c < 3; c++) data[4 * k + c] = sheet.data[from + c]
      }
    }
  }
}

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
      const ground = cover[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]
      if (!ground || step > 1 && s % 3) continue
      const density = noise((left + x * step) / 52, (top + y * step) / 34)
      if (ground === 2 || ground === 3) {
        if (density < .17 || (s >>> 15) % 4) continue
        const dark = ground === 2 ? 0x6a3640 : 0x746044
        const lit = ground === 2 ? 0xb1624c : 0xc3a574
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
        if (density < .03 || s % 3 === 1) continue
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
