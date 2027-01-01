import { fileURLToPath } from 'node:url'
import { loadImage } from '@napi-rs/canvas'
import { sculptureCount, sculptureTile } from '../src/rendering/landscape-layout.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'

export async function sculptureSheets() {
  const path = fileURLToPath(new URL('../art/architecture/demons-sculptures.png', import.meta.url))
  const source = await loadImage(path)
  const width = sculptureCount * sculptureTile.width, height = sculptureTile.height
  if (source.width !== width * closeScale || source.height !== height * closeScale) {
    throw new RangeError(`Expected ${width * closeScale}×${height * closeScale} for ${path}`)
  }
  function sheet(scale: number) {
    const { ctx, canvas } = pixels(width * scale, height * scale)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source as unknown as CanvasImageSource, 0, 0, canvas.width, canvas.height)
    if (scale === closeScale) return canvas
    // The contact shadow and depth profile must land on the same opaque plinth rim.
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height)
    for (let i = 3; i < frame.data.length; i += 4) frame.data[i] = frame.data[i] >= 128 ? 255 : 0
    ctx.putImageData(frame, 0, 0)
    return canvas
  }
  return { base: sheet(1), medium: sheet(2), close: sheet(closeScale) }
}
