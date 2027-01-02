import type { Race } from '../content/races.ts'
import { blast } from './abilities.ts'
import { authoredSites, siteRecipes, type SiteRecipe } from '../content/building-art.ts'
import { materialRecipes, type MaterialRecipe } from '../content/materials.ts'
import { debris, towerFrames } from './damage.ts'

export type OutpostRecipe = Exclude<typeof authoredSites[number], 'bombard'>

// Each variant has an intact frame, five collapse frames and three damage stages.
export const siteFrameWidth = 144
export const siteDamageX = towerFrames * siteFrameWidth
const siteWidth = siteDamageX + 3 * siteFrameWidth
export const siteHeight = 152
export const atlasWidth = 3 * siteWidth
export const damageY = 2874
const upperRows = Math.floor(damageY / siteHeight)
const rightRows = authoredSites.length * materialRecipes.length - upperRows

export function siteFrames(kind: SiteRecipe, recipe: MaterialRecipe) {
  const slot = siteRecipes.indexOf(kind)
  if (slot >= authoredSites.length) {
    // Two small buildings per row fit beside the keeps, below the last large site.
    const n = slot - authoredSites.length
    return { u: 2 * siteWidth + n % 2 * siteWidth / 2, v: rightRows * siteHeight + Math.floor(n / 2) * 76,
      w: 72, h: 76, top: 59 }
  }
  const index = slot * materialRecipes.length + materialRecipes.indexOf(recipe)
  const size = { w: siteFrameWidth, h: siteHeight, top: 115 }
  if (index < upperRows) return { ...size, u: siteWidth, v: index * siteHeight }
  return { ...size, u: 2 * siteWidth, v: (index - upperRows) * siteHeight }
}
export const abilityY = damageY + siteHeight
export const landscapeY = abilityY + blast.size

export function debrisY(material: MaterialRecipe) {
  return damageY + (material === 'wood' ? debris.size : 0)
}

// Support effects share the row with castle damage, beyond the debris and embers.
const extrasX = 1376
export const arrival = { u: extrasX, v: damageY, size: 80, frames: 6 }
export const sailTiles = { dx: -18, dy: -50, u: arrival.u + arrival.size * arrival.frames, v: damageY, size: 80, frames: 6 }
export function siteSails(recipe: SiteRecipe | 'keep', race: Race): typeof sailTiles | undefined {
  return recipe === 'mill' && race === 'humans' ? sailTiles : undefined
}

export const smoke = { u: sailTiles.u + sailTiles.size * sailTiles.frames, v: damageY, size: 24, height: 40, frames: 6 }
export const boltTiles = { u: extrasX, v: damageY + 82, size: 16 }
export const badges = ['barracks', 'hospital', 'workshop'] as const
export type Badge = typeof badges[number]
export const badgeSize = 20
export function badgeTile(kind: Badge) {
  return { u: extrasX + badges.indexOf(kind) * badgeSize, v: damageY + 100 }
}
export const materialSize = 16
export function materialTile(material: MaterialRecipe) {
  return { u: extrasX + 64 + materialRecipes.indexOf(material) * materialSize, v: damageY + 100 }
}
export const meterTile = { u: extrasX + 130, v: damageY + 100, width: 34 }
export const digitTiles = { u: extrasX + 416, v: damageY + 82, width: 9, height: 12 }
