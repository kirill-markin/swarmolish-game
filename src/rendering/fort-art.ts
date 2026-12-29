import { fragment } from './damage.ts'
import { materialRecipes, type MaterialRecipe } from '../content/materials.ts'
import { fortGeometry, fortPoint, worldPoint, type Fort } from '../fort.ts'
import type { Point } from '../world.ts'
import { shadowInk } from './lighting.ts'
import type { Brush } from './masonry.ts'
import { random } from './pixels.ts'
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

export function paintFortArt(brush: Brush, source: OffscreenCanvas) {
  const { ctx, box, line } = brush
  for (const [row, material] of materialRecipes.entries()) {
    for (let kind = 0; kind < 11; kind++) {
      const frames = fortPoses(material, kind)
      const count = kind >= 9 ? 1 : kind < 2 ? 7 : 3
      for (let frame = 0; frame < count; frame++) {
        const { u, v } = frames[frame]
        ctx.save()
        ctx.translate(u + 32, v + 48)
        if (frame < 3) {
          ctx.drawImage(source, kind * fortTile, row * fortTile, fortTile, fortTile, -32, -48, fortTile, fortTile)
          ctx.globalCompositeOperation = 'source-atop'
          for (let j = 0; j < frame; j++) {
            const x = j ? -6 : 5, y = (kind % 2 ? -x : x) / 2 - 18
            line(x, y, x + 3, y + 7, '#392639', 2)
            line(x + 3, y + 7, x - 2, y + 13, '#392639', 2)
            ctx.clearRect(x - 1, -44, 5, y + 28)
          }
        } else {
          const roll = random(83), t = (frame - 3) / 3
          for (let j = 0; j < 20; j++) {
            const x = roll(25) - 12
            const y = (kind ? -x : x) / 2 + roll(7) - 4 - roll(20) * (1 - t)
            fragment(brush, x - 2, y, 5, 3, ['#ab6938', '#bd9076', '#69708a'][row])
          }
        }
        ctx.restore()
      }
    }
  }
  for (const [i, { u, v }] of slopeShadows.entries()) {
    ctx.save()
    ctx.globalAlpha = .32
    for (let x = -18; x <= 18; x++) {
      const h = Math.min(7, 19 - Math.abs(x))
      const y = Math.round((i ? -x : x) / 2)
      box(u + 37 + x, v + 35 + y - h, 1, h * 2, shadowInk)
    }
    ctx.restore()
  }
}
