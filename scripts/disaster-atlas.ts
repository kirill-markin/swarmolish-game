import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { disasterCells } from '../src/rendering/disaster-animation.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { projection } from '../src/world-core.ts'

// Measured in the original cells. Leave the plume, moon and rising spray upright.
// Only the rim in front of the impact needs to span a projected ground radius.
function projectImpacts(source: Buffer, width: number) {
  const page = Buffer.from(source)
  function ground(name: keyof typeof disasterCells, diameter: number, center: number, front: number) {
    const [cell, contact] = disasterCells[name]
    const columns = cell < 4 ? 2 : 4
    const side = width / columns
    const left = cell % columns * side
    const top = cell < 4 ? Math.floor(cell / 2) * side : width + Math.floor((cell - 4) / 4) * side
    const anchor = side * contact
    const stretch = (front - center) / (diameter * projection / 2)
    const row = (y: number) => ((top + y) * width + left) * 4
    for (let y = 0; y < side; y++) {
      const offset = y + .5 - anchor
      const from = Math.floor(center + (offset < 0 && contact > .5 ? offset : offset * stretch))
      if (from < 0 || from >= side) page.fill(0, row(y), row(y) + side * 4)
      else source.copy(page, row(y), row(from), row(from) + side * 4)
    }
  }

  ground('armageddon', 556, 461, 556)
  ground('cataclysm', 578, 480, 569)
  ground('moonfall', 592, 428, 561)
  ground('strike', 263, 185, 220)
  ground('fireball', 283, 193, 237)
  ground('smoke', 269, 178, 218)
  ground('flash', 283, 207, 247)
  ground('plume', 280, 245, 284)
  ground('ash', 279, 239, 281)
  ground('splash', 267, 193, 251)
  ground('breaker', 282, 211, 248)
  // Dust and ripples are entirely on the ground, including their far halves.
  ground('dust', 288, 159.5, 208)
  ground('ripples', 285, 159.5, 205)
  return page
}

export async function disasterAtlas(): Promise<OffscreenCanvas> {
  const source = sharp(fileURLToPath(new URL('../art/disasters.png', import.meta.url)))
  const meta = await source.metadata()
  if (!meta.hasAlpha || meta.width !== 1280 || meta.height !== 2560) {
    throw new RangeError('Expected a transparent 1280 × 2560 disaster sheet')
  }
  const width = 768, height = width * 2
  const { data, info } = await source.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const projected = sharp(projectImpacts(data, info.width), { raw: info })
  const indexed = await projected.resize(width, height).png({ palette: true, colours: 256, dither: 0 }).toBuffer()
  const { canvas, ctx } = pixels(width, height)
  const image = ctx.createImageData(width, height)
  image.data.set(await sharp(indexed).ensureAlpha().raw().toBuffer())
  ctx.putImageData(image, 0, 0)
  return canvas
}
