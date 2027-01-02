import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { sculptureCount, treeTile, treeWidth } from '../src/rendering/landscape-layout.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { cellBounds } from './pack-close.ts'

function bounds(data: Uint8ClampedArray | Uint8Array, stride: number, rows: number, name: string) {
  const sculpture = name === 'sculpture'
  const columns = sculpture ? sculptureCount : 6
  const count = sculpture ? sculptureCount : treeWidth / treeTile.width
  const width = stride / columns, height = rows / (count / columns)
  if (!Number.isInteger(width) || !Number.isInteger(height)) throw new RangeError(`Invalid ${name} sheet ${stride}×${rows}`)
  return Array.from({ length: count }, (_, index) => {
    const x = index % columns * width, y = Math.floor(index / columns) * height
    const { l, t, r, b } = cellBounds(data, stride, { x, y, width, height }, `${name} variant ${index}`)
    return [x + l, y + t, r - l, b - t]
  })
}

export async function groveBounds(sculptures: OffscreenCanvas) {
  async function trees(name: 'oak' | 'pine' | 'basalt') {
    const path = fileURLToPath(new URL(`../art/environment/${name}-0-${closeScale}.webp`, import.meta.url))
    const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    return bounds(data, info.width, info.height, name)
  }
  const { width, height } = sculptures
  const { data } = sculptures.getContext('2d')!.getImageData(0, 0, width, height)
  return {
    oak: await trees('oak'), pine: await trees('pine'), basalt: await trees('basalt'),
    sculpture: bounds(data, width, height, 'sculpture'),
  }
}
