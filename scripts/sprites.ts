import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { Canvas } from '@napi-rs/canvas'
import sharp from 'sharp'
import { troop } from '../src/content/creatures.ts'
import { debris, embers } from '../src/rendering/damage.ts'
import { deathFrames, infantryDeath } from '../src/rendering/effects.ts'
import { landscapeY, ridgeX, treeTile } from '../src/rendering/landscape.ts'
import { digitSheet } from '../src/rendering/numbers.ts'
import { shade } from '../src/rendering/shadows.ts'
import { atlasWidth, badges, badgeSize, badgeTile, boltTiles, damageY, siteDamageX, siteFrames, smoke } from '../src/rendering/sheet.ts'
import { atlas, impact, towerBar } from '../src/rendering/soldier.ts'
import { directions, tile, troopFrames } from '../src/rendering/troop.ts'
import { vanishFrames, vanishRow } from '../src/rendering/vanish.ts'
import { portraits } from '../src/roster.ts'

type Region = Readonly<{ u: number, v: number, width: number, height: number }>
type Sheet = Readonly<{ width: number, height: number, data: Uint8ClampedArray }>

const strip = (u: number, v: number, size: number, frames: number): Region => ({ u, v, width: size * frames, height: size })

// Everything drawn in the opening battle: infantry against a lone hut among trees.
const battle: readonly Region[] = [
  { u: 0, v: 0, width: directions * tile, height: troopFrames * tile },
  strip(impact.u, impact.v, impact.size, impact.frames),
  strip(0, infantryDeath.v, infantryDeath.width, deathFrames),
  ...Array.from({ length: vanishFrames }, (_, frame) => ({
    u: atlasWidth - directions * tile, v: vanishRow(frame, troop.infantry), width: directions * tile, height: tile,
  })),
  { ...siteFrames('hut'), width: siteDamageX + 3 * 144, height: 152 },
  strip(debris.u, damageY, debris.size, debris.frames),
  strip(embers.u, damageY, embers.size, embers.frames),
  { u: smoke.u, v: smoke.v, width: smoke.size * smoke.frames, height: smoke.height },
  strip(boltTiles.u, boltTiles.v, boltTiles.size, directions),
  { u: towerBar.u, v: towerBar.v, width: towerBar.width + 2 * towerBar.border, height: 2 * (towerBar.height + towerBar.border) },
  digitSheet,
  shade.outpost, shade.troop, ...shade.vanish, ...shade.arrows, ...shade.fallenTroop,
  { u: 0, v: landscapeY, width: ridgeX, height: treeTile.height },
]
// The interface keeps the first sheet for the whole run, including the archer in the upgrade tree.
const icons: readonly Region[] = [
  ...badges.map(kind => strip(badgeTile(kind).u, badgeTile(kind).v, badgeSize, 1)),
  strip(tile, portraits[troop.archer].frame, tile, 1),
]

function keep({ width, height, data }: Sheet, regions: readonly Region[]): Sheet {
  const kept = new Uint8ClampedArray(data.length)
  for (const { u, v, width: w, height: h } of regions) {
    for (let y = v; y < v + h; y++) {
      const start = 4 * (y * width + u)
      kept.set(data.subarray(start, start + 4 * w), start)
    }
  }
  return { width, height, data: kept }
}

const output = new URL('../src/generated/', import.meta.url)

async function save(name: string, { width, height, data }: Sheet): Promise<void> {
  const { size } = await sharp(data, { raw: { width, height, channels: 4 } })
    .webp({ lossless: true })
    .toFile(fileURLToPath(new URL(name + '.webp', output)))
  console.log(`${name}.webp ${(size / 1000).toFixed(1)} kB`)
}

Object.assign(globalThis, { OffscreenCanvas: Canvas })
const [humans, demons] = (['humans', 'demons'] as const).map(race => {
  const canvas = atlas(race)
  return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
})
await mkdir(output, { recursive: true })
await Promise.all([
  save('humans', humans),
  save('demons', demons),
  save('first', keep(humans, [...battle, ...icons])),
])
