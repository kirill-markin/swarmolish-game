import type { Biome } from '../src/content/biomes.ts'
import { bark } from '../src/rendering/foliage.ts'
import { obstacleRow, ridgeX, treeTile } from '../src/rendering/landscape-layout.ts'
import { digitSheet } from '../src/rendering/numbers.ts'
import { shade } from '../src/rendering/shadows.ts'
import { atlasWidth, landscapeY } from '../src/rendering/sheet.ts'
import { impact } from '../src/rendering/soldier.ts'
import { materialize, summon } from '../src/rendering/summon.ts'
import { directions, tile } from '../src/rendering/troop.ts'
import { vanishFrames, vanishRow } from '../src/rendering/vanish.ts'

type Region = Readonly<{ u: number, v: number, width: number, height: number }>

const strip = (u: number, v: number, size: number, frames: number): Region => ({ u, v, width: size * frames, height: size })

function obstacleStrip(biome: Biome): Region {
  return { u: 0, v: landscapeY + obstacleRow(biome), width: ridgeX, height: treeTile.height }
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

export function openingScenery(source: OffscreenCanvas, biome: Biome): OffscreenCanvas {
  const regions: readonly Region[] = [
    strip(impact.u, impact.v, impact.size, impact.frames),
    { u: atlasWidth - directions * tile, v: vanishRow(0), width: directions * tile, height: vanishFrames * tile },
    { ...summon, width: materialize.length * summon.size, height: 2 * summon.size },
    digitSheet,
    ...shade.vanish, ...shade.fallenTroop,
    obstacleStrip(biome),
  ]
  const canvas = new OffscreenCanvas(source.width, source.height)
  const ctx = canvas.getContext('2d')!
  const unique = new Map(regions.map(region => [`${region.u},${region.v},${region.width},${region.height}`, region]))
  for (const { u, v, width, height } of unique.values()) ctx.drawImage(source, u, v, width, height, u, v, width, height)
  return canvas
}
