import type { Outpost, Stronghold } from '../content/buildings.ts'
import { reach, towerY } from './bombard.ts'
import { towerFrames } from './damage.ts'
import { vanishBottom } from './vanish.ts'

export type SiteKind = Outpost | Exclude<Stronghold, 'keep'>
export const siteKinds = [
  'hut', 'manor', 'abbey', 'house', 'mill', 'watchtower', 'barracks', 'hospital', 'workshop', 'arsenal',
] as const satisfies readonly SiteKind[]
export type PaintedSite = typeof siteKinds[number]
const compatibilityFrames: Partial<Record<SiteKind, PaintedSite>> = {
  stables: 'barracks', aviary: 'arsenal', menagerie: 'abbey',
} as const satisfies Record<Exclude<SiteKind, PaintedSite>, PaintedSite>

// Each kind holds an intact frame, five collapse frames and three damage stages, two kinds to a row.
export const siteDamageX = towerFrames * 144
const siteWidth = siteDamageX + 3 * 144
export const atlasWidth = 2 * siteWidth
export const damageY = Math.max(vanishBottom, towerY + reach.size)

export function siteFrames(kind: SiteKind) {
  const frame = compatibilityFrames[kind] ?? kind
  const index = siteKinds.findIndex(site => site === frame)
  return { u: index % 2 * siteWidth, v: damageY + 152 * (1 + Math.floor(index / 2)) }
}
export const abilityY = damageY + 152 * (1 + Math.ceil(siteKinds.length / 2))

// Support effects share the row with castle damage, beyond the debris and embers.
const extrasX = 1376
export const arrival = { u: extrasX, v: damageY, size: 80, frames: 6 }
export const sailTiles = { u: arrival.u + arrival.size * arrival.frames, v: damageY, size: 80, frames: 6 }
export const smoke = { u: sailTiles.u + sailTiles.size * sailTiles.frames, v: damageY, size: 24, height: 40, frames: 6 }
export const boltTiles = { u: extrasX, v: damageY + 82, size: 16 }
export const badges = ['barracks', 'hospital', 'workshop', 'arsenal', 'watchtower', 'house'] as const
export type Badge = typeof badges[number]
export const badgeSize = 20
export function badgeTile(kind: Badge) {
  return { u: extrasX + badges.indexOf(kind) * badgeSize, v: damageY + 100 }
}
export const meterTile = { u: extrasX + 130, v: damageY + 100, width: 34 }
export const hallShade = { u: extrasX + 280, v: damageY + 82, width: 136, height: 68, left: 50, top: 32 }
export const digitTiles = { u: hallShade.u + hallShade.width, v: hallShade.v, width: 9, height: 12 }
