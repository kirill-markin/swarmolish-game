import { materialRecipes, type MaterialRecipe } from '../content/materials.ts'
import { fortGeometry, fortPoint, worldPoint, type Fort } from '../fort.ts'
import type { Point } from '../world.ts'
import { wallTile } from './rampart.ts'

// Five columns between the keep frames and the outposts. Each material has
// 27 standing poses (including damage), two gates, and eight debris poses.
export const fortTile = wallTile
const stride = 37
const tile = (i: number) => ({ u: 960 + i % 5 * fortTile, v: Math.floor(i / 5) * fortTile })
export const fortPoses = (material: MaterialRecipe, kind: number) => {
  const offset = materialRecipes.indexOf(material) * stride
  return Array.from({ length: 8 }, (_, frame) => {
    if (kind >= 9 && frame < 3) return tile(offset + 27 + kind - 9)
    if (frame < 3) return tile(offset + 3 * kind + frame)
    return tile(offset + 29 + 4 * ((kind >= 9 ? kind - 9 : kind) % 2) + Math.min(frame - 3, 3))
  })
}

export function fortArt(fort: Fort, center: Point, wall: MaterialRecipe, gate: MaterialRecipe) {
  const geometry = fortGeometry(fort)
  if (!geometry.diagonal) return []
  const { span, extent } = geometry
  const pieces = []
  for (const [index, section] of fort.walls.entries()) {
    const { x, y, vertical } = section
    const p = fortPoint(center, x, y, geometry)
    const across = vertical ? p.x - center.x : p.y - center.y
    const along = vertical ? p.y - center.y : p.x - center.x
    const kind = Number(vertical) + (across < 0 ? 2 : 0) + (Math.abs(along) === span ? 4 : 0)
    pieces.push({ x, y, index, kind, frames: fortPoses(wall, kind) })
    // Give each corner to exactly one section. It falls with that section.
    if (!vertical && Math.abs(along) === extent - span / 2) {
      const corner = worldPoint(center, center.x + Math.sign(along) * extent, p.y, geometry)
      pieces.push({ ...corner, index, kind: 8, frames: fortPoses(wall, 8) })
    }
  }
  const kind = fort.gate.x > center.x ? 10 : 9
  pieces.push({ ...fort.gate, index: fort.walls.length, kind, frames: fortPoses(gate, kind) })
  return pieces
}

export const slopeShadows = [0, 1].map(n => ({
  ...tile(3 * stride + n), width: fortTile, height: fortTile, left: 32, top: 32,
}))
