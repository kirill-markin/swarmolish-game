import type { UnitArt } from '../src/content/units.ts'

type Pennant = [left: number, top: number, mast: number, bottom: number]
type Shaft = [left: number, right: number, top: number, headTop: number, headBottom: number, bottom: number]

// Coordinates in the five unmirrored ready drawings, before the atlas resize.
// The pennant is edge-on in the two straight views, exposing the beam.
const batteringRam: (Pennant | Shaft)[] = [
  [80, 46, 124, 77], [94, 44, 134, 64], [102, 154, 132, 141, 183, 194],
  [116, 140, 141, 150, 171, 177], [96, 44, 131, 68],
]
const catapult: Shaft[] = [
  [40, 145, 0, 0, 98, 115], [65, 154, 0, 0, 92, 111], [113, 174, 0, 0, 100, 116],
  [114, 175, 0, 0, 97, 113], [122, 210, 0, 0, 94, 110],
]

export function parkedEngine(ctx: OffscreenCanvasRenderingContext2D, image: OffscreenCanvas, column: number,
  base: number, index: number, art: UnitArt, shift: number) {
  const size = image.height, source = column * size
  const ram = art === 'engineer'
  const region = (ram ? batteringRam : catapult)[index].map(p => Math.round(size * p / (ram ? 256 : 288)))
  ctx.translate(-size / 2, -base)
  ctx.drawImage(image, source, 0, size, size, 0, 0, size, size)
  if (region.length === 4) {
    const [left, top, mast, bottom] = region
    ctx.clearRect(left, top, mast - left, bottom - top)
    for (let x = left; x < mast; x++) {
      const t = (mast - x) / (mast - left)
      const wave = Math.round(shift * 2 * t * Math.sin(t * 5))
      ctx.drawImage(image, source + x, top, 1, bottom - top, x, top + wave, 1, bottom - top)
    }
    return
  }

  // Keep the loaded cup and ram head rigid. Only the exposed shaft changes
  // length between the moving part and the fixed rope or timber crossbar.
  const [left, right, start, end, stop, bottom] = region
  const width = right - left
  ctx.clearRect(left, start, width, bottom - start)
  function band(y: number, h: number, target: number, height: number) {
    ctx.drawImage(image, source + left, y, width, h, left, target, width, height)
  }
  if (ram) band(start, end - start, start, end - start + shift)
  band(end, stop - end, end + shift, stop - end)
  band(stop, bottom - stop, stop + shift, bottom - stop - shift)
}
