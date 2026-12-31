import { bottomRows, contactStrip } from '../src/rendering/contact.ts'
import { defenseShadows } from '../src/rendering/shadows.ts'
import { defenseShadow } from './structure-shadows.ts'
import type { Race } from '../src/content/races.ts'
import { materialRecipes } from '../src/content/materials.ts'
import { cityTile, gatePanel, parapetTile } from '../src/rendering/city-art.ts'
import { fragment, rubbleContact } from '../src/rendering/damage.ts'
import { fortPoses } from '../src/rendering/fort-art.ts'
import { ink, type Brush } from '../src/rendering/masonry.ts'
import { pixels, random } from '../src/rendering/pixels.ts'
import { gateHeight, rampartFrames, rubble, straightTile, wallSlope, wallTile } from '../src/rendering/rampart.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import { parapet, placeGuard, wallGuards } from './parapet.ts'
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
    fragment(tile, Math.round(x), Math.round(y), 16, 8, ['#ab6938', '#bd9076'][tier])
  }
}

// Source slopes measured along the two courtyard faces in wood and stone.
// Register columns at the section center so adjacent spans share a 2:1 baseline.
const faces = {
  humans: [[.55, .53], [.59, .52]],
  demons: [[.46, .47], [.5, .47]],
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
  const guards = wallGuards(walls, cell)
  const panels: ArchitectureFrame[] = []
  const shadows: ArchitectureFrame[] = []
  for (const [tier, material] of materialRecipes.entries()) {
    const layout = defenseShadows[material]
    // Each material occupies four rows of eight cells. Columns wrap within the block.
    function sourceTile(slot: number, rowTier: number) {
      const brush = pixels(cell, cell)
      // All three door slopes occupy the free guard cells of the second material.
      const left = (slot === 30 ? 4 + rowTier : slot % 8) * cell
      const top = (slot === 30 ? 4 : rowTier * 4 + Math.floor(slot / 8)) * cell
      if (slot === 24) {
        // Match the diagonal parapet height while keeping the vertical wall's footing fixed.
        const base = 40 * scale
        const inset = 6 * scale
        brush.ctx.drawImage(walls, left, top, cell, base, 0, inset, cell, base - inset)
        brush.ctx.drawImage(walls, left, top + base, cell, cell - base, 0, base, cell, cell - base)
        return brush
      }
      const shift = shiftPerColumn(race, rowTier, slot)
      for (let x = 0; x < cell;) {
        const y = Math.round((x + .5 - cell / 2) * shift)
        let end = x + 1
        while (end < cell && Math.round((end + .5 - cell / 2) * shift) === y) end++
        brush.ctx.drawImage(walls, left + x, top, end - x, cell, x, y, end - x, cell)
        x = end
      }
      return brush
    }
    const tile = (slot: number) => sourceTile(slot, tier)
    function pile(slot: number) {
      const debris = tile(slot)
      contactStrip(debris.ctx, bottomRows(debris.canvas), 0, 0, rubbleContact, () => true)
      return debris
    }
    function closed(source: OffscreenCanvas, slope: number) {
      const door = pixels(cell, cell)
      door.ctx.drawImage(source, 0, 0)
      door.ctx.drawImage(sourceTile(30, slope + 1).canvas, 0, slope ? 0 : -8 * scale)
      return door.canvas
    }
    function standing(slot: number, stage: number, slope: number) {
      const guard = guards[slot - 4]
      const brush = slot === 30 ? sourceTile(slot, slope + 1) : tile(guard ? slot - 4 : slot)
      const gate = slot >= 19 && slot <= 22
      for (let i = 0; i < stage; i++) {
        const x = (i ? -1 : 1) * (gate ? 14 : slot === 24 ? 3 : 5)
        const y = (slot === 23 || slot === 24 || slot === 31 ? 40 : 48) + Math.round(x * slope * wallSlope)
        crack(brush, (32 + x) * scale, y * scale)
        if (slot < 4 || (slot >= 11 && slot < 15) || slot === 23 || slot === 31) {
          brush.ctx.clearRect((30 + x) * scale, 0, 4 * scale, (y - 16) * scale)
        }
      }
      if (guard) placeGuard(brush.ctx, race, material, slot - 4, guard)
      return brush.canvas
    }
    const fort: ArchitectureFrame[] = []
    const city: ArchitectureFrame[] = []
    const straight: ArchitectureFrame[] = []
    for (let kind = 0; kind < 12; kind++) {
      const slope = kind % 2 ? -1 : 1
      const poses = fortPoses(material, kind)
      for (let stage = 0; stage < 3; stage++) {
        const cityArt = standing(11 + kind, stage, slope)
        city.push({ ...cityTile(material, kind, stage), canvas: cityArt })
        if (!stage) shadows.push(defenseShadow(layout.city[kind], cityArt, kind === 8 || kind === 9 ? 'posts' : 'span', slope))
        if (kind < 9 || (kind < 11 && stage === 0)) {
          const face = kind === 8 ? 0 : kind >= 9 ? -slope : slope
          const canvas = standing(kind, stage, kind === 8 ? 0 : slope)
          fort.push({ ...poses[stage], canvas })
          if (!stage) {
            shadows.push(defenseShadow(layout.fort[kind], canvas, kind === 8 ? 'corner' : kind >= 9 ? 'posts' : 'span', face))
            if (kind >= 9) shadows.push(defenseShadow(layout.doors[kind - 9], closed(canvas, face), 'span', face))
          }
        }
      }
    }
    if (tier === 0) {
      for (const slope of [-1, 0, 1]) for (let stage = 0; stage < 3; stage++) {
        panels.push({ ...gatePanel(slope, stage), canvas: standing(30, stage, slope) })
      }
    }

    const { u, gate } = rampartFrames(material)
    for (let direction = 0; direction < 2; direction++) {
      const poses = fortPoses(material, direction)
      for (let n = 3; n < rubble; n++) {
        const debris = pile(26 + direction)
        breakApart(debris, tier, (n - 2) / (rubble - 3))
        fort.push({ ...poses[n], canvas: debris.canvas, translucent: true })
      }
      for (let n = 0; n <= rubble; n++) {
        const debris = n >= 3 ? pile(28 + direction) : undefined
        if (debris) breakApart(debris, tier, (n - 2) / (rubble - 2))
        const canvas = debris?.canvas ?? standing(23 + direction, n, 0)
        const vertical = direction === 1
        straight.push({ ...straightTile(material, vertical, false, n), canvas, translucent: !!debris })
        if (n < 3) {
          if (!vertical) straight.push({ ...parapetTile(material, n), canvas: parapet(canvas, race, material) })
          const opposite = pixels(cell, cell)
          if (vertical) {
            opposite.ctx.translate(cell, 0)
            opposite.ctx.scale(-1, 1)
          }
          opposite.ctx.drawImage(vertical ? canvas : standing(31, n, 0), 0, 0)
          straight.push({ ...straightTile(material, vertical, true, n), canvas: opposite.canvas })
          if (!n) {
            const support = vertical ? 'side' : 'wall'
            shadows.push(defenseShadow(layout.straight[direction], canvas, support, 0))
            shadows.push(defenseShadow(layout.reverse[direction], opposite.canvas, support, 0))
          }
        }
      }
    }
    const gateTile = tile(25)
    // The bottom of this cell holds the path arrows, which cast no shadow.
    const posts = pixels(cell, gateHeight * scale)
    posts.ctx.drawImage(gateTile.canvas, 0, 0)
    shadows.push(defenseShadow(layout.gate, posts.canvas, 'gate', 0))
    shadows.push(defenseShadow(layout.doors[2], closed(posts.canvas, 0), 'closed', 0))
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
  yield { name: 'defense-shadows', frames: shadows }
}
