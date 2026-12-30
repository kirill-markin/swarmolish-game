import { materialRecipes, type MaterialRecipe as Material } from '../content/materials.ts'
import { diagonalStep, fortProfiles, originalFortProfile } from '../fort.ts'
import { projection } from '../world.ts'
import { ring } from './effects.ts'

const { span } = fortProfiles[originalFortProfile]

export const wallTile = 64
export const wallY = ring.v + ring.rows * ring.height
export const gateY = wallY + 2 * wallTile
export const rubble = 7
export const wallBase = 4
export const wallSlope = projection
// An overhanging end shares the depth of the last pixel inside its ground span.
export const wallHalfWidth = diagonalStep / 2
export const wallDepthLimit = wallHalfWidth - .5
export const sideBase = Math.round(diagonalStep * projection)
export const legacySideBase = Math.round(span * projection) / 2
export const gateHeight = 40 + wallBase

const rampartVariants = {
  wood: { u: 520, wall: wallY - 3 * wallTile, gate: gateY - 3 * wallTile },
  brick: { u: 520, wall: wallY, gate: gateY },
  stone: { u: 0, wall: wallY, gate: gateY },
} as const satisfies Record<Material, { u: number, wall: number, gate: number }>

export function rampartFrames(material: Material) {
  return rampartVariants[material]
}

export function straightTile(material: Material, vertical: boolean, reverse: boolean, stage: number) {
  const { u, wall } = rampartFrames(material)
  // Opposite courtyard views sit in the strip below the diagonal fort frames.
  if (reverse && stage < 3) {
    const row = 2 * materialRecipes.indexOf(material) + Number(vertical)
    return { u: 1040 + stage * wallTile, v: gateY - (5 - row) * wallTile }
  }
  return { u: u + stage * wallTile, v: wall + Number(vertical) * wallTile }
}
