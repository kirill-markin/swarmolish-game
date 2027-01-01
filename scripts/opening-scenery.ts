import type { Biome } from '../src/content/biomes.ts'
import { bark } from '../src/rendering/foliage.ts'
import { obstacleRow, treeWidth, treeTile } from '../src/rendering/landscape-layout.ts'
import { digitSheet, unitBar } from '../src/rendering/numbers.ts'
import { shade } from '../src/rendering/shadows.ts'
import { atlasWidth, landscapeY } from '../src/rendering/sheet.ts'
import { impact } from '../src/rendering/soldier.ts'
import { materialize, summon } from '../src/rendering/summon.ts'
import { directions, tile } from '../src/rendering/troop.ts'
import { vanishFrames, vanishRow } from '../src/rendering/vanish.ts'

type Region = Readonly<{ u: number, v: number, width: number, height: number }>

const strip = (u: number, v: number, size: number, frames: number): Region => ({ u, v, width: size * frames, height: size })

function obstacleStrip(biome: Biome): Region {
  return { u: 0, v: landscapeY + obstacleRow(biome), width: treeWidth, height: treeTile.height }
}

// The opening palette collapses the bark into a single brown. Keep only the original trunk pixels.
export function openingBark(source: OffscreenCanvas, biome: Biome) {
  const { u, v, width, height } = obstacleStrip(biome)
  const pixels = source.getContext('2d')!.getImageData(u, v, width, height).data
  const colors = new Set(bark.map(color => parseInt(color.slice(1), 16)))
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb = pixels[i] << 16 | pixels[i + 1] << 8 | pixels[i + 2]
    if (!colors.has(rgb)) pixels[i + 3] = 0
  }
  return { input: Buffer.from(pixels), raw: { width, height, channels: 4 as const }, left: u, top: v }
}

function openingRegions(biome: Biome): readonly Region[] {
  return [
    strip(impact.u, impact.v, impact.size, impact.frames),
    { u: atlasWidth - directions * tile, v: vanishRow(0), width: directions * tile, height: vanishFrames * tile },
    { ...summon, width: materialize.length * summon.size, height: 2 * summon.size },
    digitSheet,
    ...shade.vanish,
    obstacleStrip(biome),
  ]
}

export function openingScenery(source: OffscreenCanvas, biome: Biome): OffscreenCanvas {
  const canvas = new OffscreenCanvas(source.width, source.height)
  const ctx = canvas.getContext('2d')!
  for (const { u, v, width, height } of openingRegions(biome)) ctx.drawImage(source, u, v, width, height, u, v, width, height)
  return canvas
}

// WebGL's repeating sampler addresses these same texels with the full atlas UVs.
// Pack after quantization so fewer transparent pixels don't change the palette.
export function packOpening(source: Buffer, biome: Biome) {
  const raw = { width: 1296, height: 980, channels: 4 as const }
  const pixels = Buffer.alloc(raw.width * raw.height * 4)
  const packed: Region[] = []
  for (const { u, v, width, height } of [...openingRegions(biome), unitBar]) {
    const x = u % raw.width, y = v % raw.height
    if (x + width > raw.width || y + height > raw.height || packed.some(r =>
      x < r.u + r.width && x + width > r.u && y < r.v + r.height && y + height > r.v)) {
      throw new Error(`Opening sheet cannot fit the atlas region at ${u},${v}.`)
    }
    packed.push({ u: x, v: y, width, height })
    for (let row = 0; row < height; row++) {
      const start = ((v + row) * atlasWidth + u) * 4
      source.copy(pixels, ((y + row) * raw.width + x) * 4, start, start + width * 4)
    }
  }
  return { pixels, raw }
}
