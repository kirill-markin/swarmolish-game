import { materialRecipes, type MaterialRecipe } from '../content/materials.ts'
import { fortTile } from './fort-art.ts'
import { atlasWidth, siteHeight } from './sheet.ts'
import { vanishTop } from './vanish.ts'

// Twelve columns below the third outpost strip, clear of the vanish frames on its right.
// Four faces, two single gateposts and two pairs of gateposts seen from either side, each with three damage stages.
export const cityGate = 6
const stride = (cityGate + 4) * 3
const origin = 2 * atlasWidth / 3
const top = Math.floor(vanishTop / siteHeight) * siteHeight
const tile = (i: number) => ({ u: origin + i % 12 * fortTile, v: top + Math.floor(i / 12) * fortTile })
export const cityTile = (material: MaterialRecipe, kind: number, damage: number) =>
  tile(materialRecipes.indexOf(material) * stride + kind * 3 + damage)
const doors = materialRecipes.length * stride
export const gatePanel = (slope: number, damage: number) => tile(doors + (slope + 1) * 3 + damage)

// Four rows of diagonal sentries shared by keep and city walls.
export function firingPost(material: MaterialRecipe, face: number, stage: number, shot: number) {
  const i = (materialRecipes.indexOf(material) * 4 + face) * 6 + stage * 2 + shot
  return tile(72 + i)
}
