import type { Biome } from '../src/content/biomes.ts'
import type { StrongholdSpec } from '../src/content/buildings.ts'
import { materialAt, materialFor } from '../src/content/materials.ts'
import type { Race } from '../src/content/races.ts'
import { debris, embers } from '../src/rendering/damage.ts'
import { obstacleRow, ridgeX, treeTile } from '../src/rendering/landscape-layout.ts'
import { digitSheet } from '../src/rendering/numbers.ts'
import { shade, siteShadow } from '../src/rendering/shadows.ts'
import { atlasWidth, boltTiles, damageY, landscapeY, siteDamageX, siteFrames, siteSails, smoke } from '../src/rendering/sheet.ts'
import { impact, keepFrames, siteMeter } from '../src/rendering/soldier.ts'
import { directions, tile } from '../src/rendering/troop.ts'
import { vanishFrames, vanishRow } from '../src/rendering/vanish.ts'

type Region = Readonly<{ u: number, v: number, width: number, height: number }>

const strip = (u: number, v: number, size: number, frames: number): Region => ({ u, v, width: size * frames, height: size })

function siteRegions({ art, radius, materialSchedule }: StrongholdSpec, race: Race): Region[] {
  const material = materialFor(materialAt(materialSchedule, 1)).art
  const meter = siteMeter(radius)
  const regions: Region[] = [
    { u: meter.u, v: meter.v, width: meter.width + 2 * meter.border, height: 2 * (meter.height + meter.border) },
    siteShadow(art, radius),
  ]
  if (art === 'keep') {
    const { u, v, damage, collapse } = keepFrames(material)
    regions.push(
      { u, v, width: 144, height: 152 },
      { u, v: damage, width: 3 * 144, height: 152 },
      ...collapse.map(frame => ({ ...frame, width: 144, height: 152 })),
    )
  } else {
    regions.push({ ...siteFrames(art, material), width: siteDamageX + 3 * 144, height: 152 })
    const sails = siteSails(art, race)
    if (sails) regions.push(strip(sails.u, sails.v, sails.size, sails.frames))
  }
  return regions
}

export function openingScenery(source: OffscreenCanvas, buildings: readonly StrongholdSpec[], race: Race, biome: Biome): OffscreenCanvas {
  const regions: readonly Region[] = [
    strip(boltTiles.u, boltTiles.v, boltTiles.size, directions),
    strip(impact.u, impact.v, impact.size, impact.frames),
    { u: atlasWidth - directions * tile, v: vanishRow(0), width: directions * tile, height: vanishFrames * tile },
    ...buildings.flatMap(spec => siteRegions(spec, race)),
    strip(debris.u, damageY, debris.size, debris.frames),
    strip(embers.u, damageY, embers.size, embers.frames),
    { u: smoke.u, v: smoke.v, width: smoke.size * smoke.frames, height: smoke.height },
    digitSheet,
    shade.troop, ...shade.vanish, ...shade.arrows, ...shade.fallenTroop,
    { u: 0, v: landscapeY + obstacleRow(biome), width: ridgeX, height: treeTile.height },
  ]
  const canvas = new OffscreenCanvas(source.width, source.height)
  const ctx = canvas.getContext('2d')!
  const unique = new Map(regions.map(region => [`${region.u},${region.v},${region.width},${region.height}`, region]))
  for (const { u, v, width, height } of unique.values()) ctx.drawImage(source, u, v, width, height, u, v, width, height)
  return canvas
}
