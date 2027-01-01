import { writeFile } from 'node:fs/promises'
import { groveShadow } from '../src/rendering/grove-shadows.ts'
import { basaltRow, canopyWidth, pineRow, treeFrame } from '../src/rendering/landscape.ts'
import { canopyTile, ridgeHeight, ridgeX, sculptureTile, treeTile, treeWidth } from '../src/rendering/landscape-layout.ts'
import { contactProfile } from './contact-profile.ts'

// The opening ground worker has no sprite sheet. It shares the same silhouettes
// as atlas tiles, including the legacy row of volcanic needles.
export async function bakeGroveShadows(canvas: OffscreenCanvas, output: URL) {
  const sheet = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  const shadows: Record<string, number[]> = {}
  const basalt: Record<string, number[]> = {}
  const matureBasalt = treeFrame('basalt', 0, 1)
  function row(v: number, start: number, end: number, { width, height, top }: typeof treeTile) {
    for (let u = start; u < end; u += width) {
      const rock = v === basaltRow || v === treeTile.height || v === matureBasalt.v && u >= matureBasalt.u
      const { runs, feet } = groveShadow(sheet, v * sheet.width + u, width, height, top, 1, rock ? 'rock' : 'trunk')
      shadows[v + ',' + u] = runs
      if (rock) basalt[v + ',' + u] = contactProfile(Array.from(feet, y => y ? y - 1 - top : NaN))
    }
  }
  for (const v of [0, treeTile.height, pineRow, basaltRow]) row(v, 0, treeWidth, treeTile)
  row(basaltRow, treeWidth, ridgeX, sculptureTile)
  row(ridgeHeight, 0, canopyWidth, canopyTile)
  await writeFile(new URL('grove-shadows.json', output), JSON.stringify(shadows))
  await writeFile(new URL('basalt-depth.json', output), JSON.stringify(basalt))
}
