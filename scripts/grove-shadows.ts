import { writeFile } from 'node:fs/promises'
import { groveShadow } from '../src/rendering/grove-shadows.ts'
import { basaltRow, canopyWidth, pineRow, treeFrame } from '../src/rendering/landscape.ts'
import { canopyTile, ridgeHeight, ridgeX, treeTile } from '../src/rendering/landscape-layout.ts'

// The opening ground worker has no sprite sheet. It shares the same silhouettes
// as atlas tiles, including the legacy row of volcanic needles.
export function bakeGroveShadows(canvas: OffscreenCanvas, output: URL) {
  const sheet = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  const shadows: Record<string, number[]> = {}
  const matureBasalt = treeFrame(true, false, 0, 1)
  function row(v: number, end: number, { width, height, top }: typeof treeTile) {
    for (let u = 0; u < end; u += width) {
      const rock = v === basaltRow || v === treeTile.height || v === matureBasalt.v && u >= matureBasalt.u
      shadows[v + ',' + u] = groveShadow(sheet, v * sheet.width + u, width, height, top, 1, rock ? 'rock' : 'trunk')
    }
  }
  for (const v of [0, treeTile.height, pineRow, basaltRow]) row(v, ridgeX, treeTile)
  row(ridgeHeight, canopyWidth, canopyTile)
  return writeFile(new URL('grove-shadows.json', output), JSON.stringify(shadows))
}
