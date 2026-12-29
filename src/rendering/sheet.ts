import type { Race } from '../content/races.ts'
import { blast } from './abilities.ts'
import { siteRecipes, type SiteRecipe } from '../content/building-art.ts'
import { materialRecipes, type MaterialRecipe } from '../content/materials.ts'
import { reach, towerY } from './bombard.ts'
import { towerFrames } from './damage.ts'
import { vanishBottom, vanishTop } from './vanish.ts'

export type OutpostRecipe = Exclude<SiteRecipe, 'bombard'>

// Each variant has an intact frame, five collapse frames and three damage stages.
export const siteFrameWidth = 144
export const siteDamageX = towerFrames * siteFrameWidth
const siteWidth = siteDamageX + 3 * siteFrameWidth
export const siteHeight = 152
export const atlasWidth = 3 * siteWidth
export const damageY = Math.max(vanishBottom, towerY + reach.size)
const upperRows = Math.floor(damageY / siteHeight)
const outerRows = Math.floor(vanishTop / siteHeight)

export function siteFrames(kind: SiteRecipe, recipe: MaterialRecipe) {
  const index = siteRecipes.indexOf(kind) * materialRecipes.length + materialRecipes.indexOf(recipe)
  if (index < upperRows) return { u: siteWidth, v: index * siteHeight }
  if (index < upperRows + outerRows) return { u: 2 * siteWidth, v: (index - upperRows) * siteHeight }
  const row = index - upperRows - outerRows
  return { u: row % 3 * siteWidth, v: damageY + siteHeight * (1 + Math.floor(row / 3)) }
}
const lowerRows = Math.ceil((siteRecipes.length * materialRecipes.length - upperRows - outerRows) / 3)
export const abilityY = damageY + siteHeight * (1 + lowerRows)
export const landscapeY = abilityY + blast.size

// Support effects share the row with castle damage, beyond the debris and embers.
const extrasX = 1376
export const arrival = { u: extrasX, v: damageY, size: 80, frames: 6 }
export const sailTiles = { dx: -18, dy: -43, u: arrival.u + arrival.size * arrival.frames, v: damageY, size: 80, frames: 6 }
export function siteSails(recipe: SiteRecipe | 'keep', race: Race): typeof sailTiles | undefined {
  return recipe === 'mill' && race === 'humans' ? sailTiles : undefined
}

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
