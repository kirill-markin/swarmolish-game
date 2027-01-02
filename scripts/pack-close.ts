import { pixels } from '../src/rendering/pixels.ts'
import { unitFrame, unitPageWidth, type FieldArt } from '../src/rendering/unit-sheet.ts'
import { wizardFrame } from '../src/rendering/wizard-frame.ts'

type Crop = { x: number, y: number, width: number, height: number, u: number, v: number }

// Trim transparent margins and share identical poses so even the largest 4x
// sheet fits a 4096px texture. Shadows have their own asymmetric silhouettes.
export function packClose(page: OffscreenCanvas, art: FieldArt | 'wizard', scale: number) {
  const tile = art === 'wizard' ? wizardFrame : unitFrame(art, 0, 0)
  const w = tile.width * scale, h = tile.height * scale, shadow = tile.shadowRows * scale
  const views = page.width / w, frames = page.height / (h + shadow)
  const cells = Array.from({ length: views * frames * 2 }, (_, index) => {
    const row = Math.floor(index / views), view = index % views
    // The close shader reflects the eastern body crop. Shadows keep their own lighting.
    const mirror = row < frames && view > views / 4 && view < 3 * views / 4
    const x = (mirror ? (3 * views / 2 - view) % views : view) * w
    const y = row < frames ? row * h : frames * h + (row - frames) * shadow
    const height = row < frames ? h : shadow
    return { x, y, width: w, height }
  })
  return packCells(page, art, cells)
}

type Cell = Pick<Crop, 'x' | 'y' | 'width' | 'height'>

export function cellBounds(data: Uint8ClampedArray | Uint8Array, stride: number, { x, y, width, height }: Cell, name: string) {
  let l = width, r = 0, t = height, b = 0
  for (let j = 0; j < height; j++) {
    let p = ((y + j) * stride + x) * 4 + 3
    for (let i = 0; i < width; i++, p += 4) {
      if (!data[p]) continue
      l = Math.min(l, i)
      r = Math.max(r, i + 1)
      t = Math.min(t, j)
      b = Math.max(b, j + 1)
    }
  }
  if (r <= l || b <= t) throw new RangeError(`Empty ${name}`)
  return { l, t, r, b }
}

export function packCells(page: OffscreenCanvas, art: string, cells: Cell[]) {
  const data = page.getContext('2d')!.getImageData(0, 0, page.width, page.height).data
  const unique: Crop[] = []
  function same(a: Crop, b: Crop) {
    if (a.width !== b.width || a.height !== b.height) return false
    for (let y = 0; y < a.height; y++) {
      const i = ((a.y + y) * page.width + a.x) * 4
      const j = ((b.y + y) * page.width + b.x) * 4
      for (let x = 0; x < a.width * 4; x++) if (data[i + x] !== data[j + x]) return false
    }
    return true
  }
  const frames = cells.map((cell, index) => {
    const { l, t, r, b } = cellBounds(data, page.width, cell, `${art} close frame ${index}`)
    const crop = { x: cell.x + l, y: cell.y + t, width: r - l, height: b - t, u: 0, v: 0 }
    const match = unique.find(other => same(crop, other))
    if (!match) unique.push(crop)
    return { l, t, r, b, rect: match ?? crop }
  })
  let width = 0, height = 0, u = 0, v = 0
  for (const rect of unique.sort((a, b) => b.height - a.height)) {
    if (u + rect.width > unitPageWidth) {
      u = 0
      v = height
    }
    rect.u = u
    rect.v = v
    u += rect.width
    width = Math.max(width, u)
    height = Math.max(height, v + rect.height)
  }
  if (Math.max(width, height) > unitPageWidth) throw new RangeError(`${art} close atlas too large: ${width}×${height}`)
  const packed = pixels(width, height)
  for (const { x, y, width, height, u, v } of unique) {
    packed.ctx.drawImage(page, x, y, width, height, u, v, width, height)
  }
  const layout = frames.flatMap(({ l, t, r, b, rect }) => [rect.u, rect.v, l, t, r, b])
  return { canvas: packed.canvas, layout }
}
