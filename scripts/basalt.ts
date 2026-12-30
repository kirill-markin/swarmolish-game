import { Canvas } from '@napi-rs/canvas'
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
import { basaltBounds, basaltGrove } from '../src/rendering/basalt.ts'
import { canopyRadii, trees } from '../src/rendering/landscape.ts'
import { canopyTile, treeTile, treeVariants } from '../src/rendering/landscape-layout.ts'
import { pixels } from '../src/rendering/pixels.ts'

Object.assign(globalThis, { OffscreenCanvas: Canvas })

for (let growth = 0; growth <= canopyRadii.length; growth++) {
  const tile = growth ? canopyTile : treeTile
  const columns = growth ? treeVariants : 6
  const rows = growth ? 1 : trees.length / columns
  const radius = canopyRadii[growth - 1] ?? Math.max(...trees.map(tree => tree.radius))
  // Trim the unused canopy space symmetrically and keep the original margin below the root.
  const { half, top } = basaltBounds(radius)
  for (const scale of [2, 4]) {
    const w = 2 * half * scale, h = (top + tile.height - tile.top) * scale
    const sheet = pixels(w * columns, h * rows)
    for (let i = 0; i < rows * columns; i++) {
      const x = (i % columns + .5) * w, y = Math.floor(i / columns) * h + top * scale
      basaltGrove(sheet, x, y, growth ? radius : trees[i].radius, i % treeVariants, scale)
    }
    const { width, height } = sheet.canvas
    const { data } = sheet.ctx.getImageData(0, 0, width, height)
    const path = new URL(`../art/environment/basalt-${growth}-${scale}.webp`, import.meta.url)
    await sharp(data, { raw: { width, height, channels: 4 } })
      .webp({ lossless: true, effort: 6 }).toFile(fileURLToPath(path))
  }
}
