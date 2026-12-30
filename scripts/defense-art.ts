import type { Race } from '../src/content/races.ts'
import { materialRecipes } from '../src/content/materials.ts'
import { cityTile, gatePanel, gateShadows } from '../src/rendering/city-art.ts'
import { fragment } from '../src/rendering/damage.ts'
import { fortPoses, slopeShadows } from '../src/rendering/fort-art.ts'
import { shadowInk } from '../src/rendering/lighting.ts'
import { ink, type Brush } from '../src/rendering/masonry.ts'
import { pixels, random } from '../src/rendering/pixels.ts'
import { gateHeight, rampartFrames, rubble, straightTile, wallSlope, wallTile } from '../src/rendering/rampart.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import type { ArchitectureFrame } from './architecture.ts'

const cell = wallTile * scale

function crack({ ctx, line }: Brush, x: number, y: number) {
  ctx.globalCompositeOperation = 'source-atop'
  for (const [dx, width, color] of [[0, 7, '#ffd18a'], [2, 6, ink]] as const) {
    line(x + dx, y - 64, x + dx + 10, y - 42, color, width)
    line(x + dx + 10, y - 42, x + dx - 7, y - 32, color, width)
    line(x + dx - 7, y - 32, x + dx, y - 12, color, width - 2)
  }
}

function breakApart(tile: Brush, tier: number, phase: number) {
  const rand = random(83)
  const { ctx } = tile
  ctx.globalAlpha = 1 - phase
  for (let i = 0; i < 17; i++) {
    const x = 128 + (rand(100) - 50) * (1 + phase)
    const y = 158 + rand(26) - (40 + rand(95)) * 4 * phase * (1 - phase)
    fragment(tile, Math.round(x), Math.round(y), 16, 8, ['#ab6938', '#bd9076', '#69708a'][tier])
  }
}

// Source slopes measured along the two courtyard faces in wood, brick and stone.
// Register columns at the section center so adjacent spans share a 2:1 baseline.
const faces = {
  humans: [[.55, .53], [.59, .52], [.57, .53]],
  demons: [[.46, .47], [.5, .47], [.5, .49]],
}

function shiftPerColumn(race: Race, tier: number, slot: number) {
  const face = slot < 8 ? slot : slot >= 11 && slot < 19 ? slot - 11 : undefined
  if (face !== undefined) return (face % 2 ? -1 : 1) * (wallSlope - faces[race][tier][(face >> 1) % 2])
  if (slot === 30) return (tier - 1) * (wallSlope - .54)
  if (slot === 26 || slot === 27) return (slot === 26 ? 1 : -1) * (wallSlope - .54)
  if (slot === 9 || slot === 10 || (slot >= 19 && slot <= 22)) return (slot % 2 ? 1 : -1) * (wallSlope - .54)
  return 0
}

export function* defenseArt(walls: CanvasImageSource, race: Race) {
  const panels: ArchitectureFrame[] = []
  for (const [tier, material] of materialRecipes.entries()) {
    // Each material occupies four rows of eight cells. Columns wrap within the block.
    function tile(slot: number) {
      const brush = pixels(cell, cell)
      const row = tier * 4 + Math.floor(slot / 8)
      const shift = shiftPerColumn(race, tier, slot)
      for (let x = 0; x < cell;) {
        const y = Math.round((x + .5 - cell / 2) * shift)
        let end = x + 1
        while (end < cell && Math.round((end + .5 - cell / 2) * shift) === y) end++
        brush.ctx.drawImage(walls, slot % 8 * cell + x, row * cell, end - x, cell, x, y, end - x, cell)
        x = end
      }
      return brush
    }
    function standing(slot: number, stage: number, slope: number) {
      const brush = tile(slot)
      const gate = slot >= 19 && slot <= 22
      for (let i = 0; i < stage; i++) {
        const x = (i ? -1 : 1) * (gate ? 14 : slot === 24 ? 3 : 5)
        const y = (slot === 23 || slot === 24 || slot === 31 ? 40 : 48) + Math.round(x * slope * wallSlope)
        crack(brush, (32 + x) * scale, y * scale)
        if (slot < 4 || (slot >= 11 && slot < 15) || slot === 23 || slot === 31) {
          brush.ctx.clearRect((30 + x) * scale, 0, 4 * scale, (y - 16) * scale)
        }
      }
      return brush.canvas
    }
    const fort: ArchitectureFrame[] = []
    const city: ArchitectureFrame[] = []
    const straight: ArchitectureFrame[] = []
    for (let kind = 0; kind < 12; kind++) {
      const slope = kind % 2 ? -1 : 1
      const poses = fortPoses(material, kind)
      for (let stage = 0; stage < 3; stage++) {
        city.push({ ...cityTile(material, kind, stage), canvas: standing(11 + kind, stage, slope) })
        if (kind < 9 || (kind < 11 && stage === 0)) {
          fort.push({ ...poses[stage], canvas: standing(kind, stage, kind === 8 ? 0 : slope) })
        }
      }
    }
    for (let stage = 0; stage < 3; stage++) {
      // The three panel cells hold the shared keep doors in slope order.
      panels.push({ ...gatePanel(tier - 1, stage), canvas: standing(30, stage, tier - 1) })
    }

    const { u, gate } = rampartFrames(material)
    for (let direction = 0; direction < 2; direction++) {
      const poses = fortPoses(material, direction)
      for (let n = 3; n < rubble; n++) {
        const debris = tile(26 + direction)
        breakApart(debris, tier, (n - 2) / (rubble - 3))
        fort.push({ ...poses[n], canvas: debris.canvas, translucent: true })
      }
      for (let n = 0; n <= rubble; n++) {
        const debris = n >= 3 ? tile(28 + direction) : undefined
        if (debris) breakApart(debris, tier, (n - 2) / (rubble - 2))
        const canvas = debris?.canvas ?? standing(23 + direction, n, 0)
        const vertical = direction === 1
        straight.push({ ...straightTile(material, vertical, false, n), canvas, translucent: !!debris })
        if (n < 3) {
          const opposite = pixels(cell, cell)
          if (vertical) {
            opposite.ctx.translate(cell, 0)
            opposite.ctx.scale(-1, 1)
          }
          opposite.ctx.drawImage(vertical ? canvas : standing(31, n, 0), 0, 0)
          straight.push({ ...straightTile(material, vertical, true, n), canvas: opposite.canvas })
        }
      }
    }
    const gateTile = tile(25)
    for (const [y, h] of [[0, gateHeight], [gateHeight, wallTile - gateHeight]]) {
      const sprite = pixels(cell, h * scale)
      sprite.ctx.drawImage(gateTile.canvas, 0, -y * scale)
      straight.push({ u, v: gate + y, canvas: sprite.canvas })
    }
    yield { name: 'fort-' + material, frames: fort }
    yield { name: 'city-' + material, frames: city }
    yield { name: 'straight-' + material, frames: straight }
  }
  yield { name: 'panels', frames: panels }
}

export function paintDefenseShadows({ ctx, box, scale: density }: Brush) {
  ctx.save()
  ctx.globalAlpha = .32
  for (const [i, { u, v }] of slopeShadows.entries()) {
    for (let x = -18; x <= 18; x += 1 / density) {
      const h = Math.min(7, 19 - Math.abs(x))
      const y = Math.round((i ? -x : x) * wallSlope * density) / density
      box(u + 37 + x, v + 35 + y - h, 1 / density, h * 2, shadowInk)
    }
    const mask = pixels(wallTile * density, wallTile * density)
    for (const x of [-14, 14]) {
      const y = Math.round(x * (i ? -1 : 1) * wallSlope)
      for (let j = 0; j <= 8 * density; j++) {
        mask.oval((32 + x) * density + j, (32 + y) * density + Math.round(j / 2), 5 * density, 3 * density, shadowInk)
      }
    }
    ctx.drawImage(mask.canvas, gateShadows[i].u, gateShadows[i].v, wallTile, wallTile)
  }
  ctx.restore()
}
