import type { Biome } from '../src/content/biomes.ts'
import { obstacleRow, ridgeX, treeTile } from '../src/rendering/landscape-layout.ts'
import { digitSheet } from '../src/rendering/numbers.ts'
import { shade, siteShadow } from '../src/rendering/shadows.ts'
import { atlasWidth, landscapeY } from '../src/rendering/sheet.ts'
import { guardBar, impact } from '../src/rendering/soldier.ts'
import { directions, tile } from '../src/rendering/troop.ts'
import { vanishFrames, vanishRow } from '../src/rendering/vanish.ts'

type Region = Readonly<{ u: number, v: number, width: number, height: number }>

const strip = (u: number, v: number, size: number, frames: number): Region => ({ u, v, width: size * frames, height: size })

export function openingScenery(source: OffscreenCanvas, biome: Biome): OffscreenCanvas {
  const regions: readonly Region[] = [
    strip(impact.u, impact.v, impact.size, impact.frames),
    { u: atlasWidth - directions * tile, v: vanishRow(0), width: directions * tile, height: vanishFrames * tile },
    { u: guardBar.u, v: guardBar.v, width: guardBar.width + 2 * guardBar.border, height: 2 * (guardBar.height + guardBar.border) },
    digitSheet,
    shade.troop, ...shade.vanish, ...shade.fallenTroop,
    { u: 0, v: landscapeY + obstacleRow(biome), width: ridgeX, height: treeTile.height },
  ]
  const canvas = new OffscreenCanvas(source.width, source.height)
  const ctx = canvas.getContext('2d')!
  const unique = new Map(regions.map(region => [`${region.u},${region.v},${region.width},${region.height}`, region]))
  for (const { u, v, width, height } of unique.values()) ctx.drawImage(source, u, v, width, height, u, v, width, height)
  return canvas
}
