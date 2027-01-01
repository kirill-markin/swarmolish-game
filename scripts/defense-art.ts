import { bottomRows, contactStrip } from '../src/rendering/contact.ts'
import { defenseShadows } from '../src/rendering/shadows.ts'
import { defenseShadow } from './structure-shadows.ts'
import type { artwork } from './art.ts'
import { materialRecipes } from '../src/content/materials.ts'
import { cityGate, cityTile, gatePanel } from '../src/rendering/city-art.ts'
import { crack, fragment, rubbleContact } from '../src/rendering/damage.ts'
import { fortPoses } from '../src/rendering/fort-art.ts'
import type { Brush } from '../src/rendering/masonry.ts'
import { pixels, random } from '../src/rendering/pixels.ts'
import { gateHeight, rampartFrames, rubble, straightTile, wallSlope, wallTile } from '../src/rendering/rampart.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import { placeGuard } from './parapet.ts'
import type { ArchitectureFrame } from './architecture.ts'
import { registerSpan } from './architecture-offsets.ts'

const cell = wallTile * scale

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

export function* defenseArt({ race, walls, guards }: Awaited<ReturnType<typeof artwork>>) {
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
        // Extend the inner boards to support a planted pair of feet in every bearing.
        const edge = race === 'humans' ? 136 : 132
        const boards = pixels(cell, cell)
        boards.ctx.drawImage(brush.canvas, 0, 0, edge, cell, 0, 0, edge, cell)
        boards.ctx.drawImage(brush.canvas, edge, 0, 10, cell, edge, 0, 14, cell)
        boards.ctx.drawImage(brush.canvas, edge, 0, cell - edge, cell, edge + 14, 0, cell - edge, cell)
        return boards
      }
      brush.ctx.drawImage(walls, left, top, cell, cell, 0, 0, cell, cell)
      return brush
    }
    const tile = (slot: number) => {
      const brush = sourceTile(slot, tier)
      if (slot < 4 || (slot >= 11 && slot < 15)) {
        registerSpan(brush.canvas, race, material, slot < 4 ? slot : slot - 11)
      }
      return brush
    }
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
        crack(brush, 32 + x, y - 16, i ? -1 : 1)
        if (slot < 4 || (slot >= 11 && slot < 15) || slot === 23 || slot === 31) {
          brush.ctx.clearRect((30 + x) * scale, 0, 4 * scale, (y - 16) * scale)
        }
      }
      if (guard) placeGuard(brush.ctx, slot - 4, guard)
      return brush.canvas
    }
    // The upper post in either keep gate is the full, unobscured round tower.
    function tower(facing: number, stage: number) {
      const brush = pixels(cell, cell)
      const gate = tile(9 + facing)
      const center = facing ? 184 : 72
      brush.ctx.drawImage(gate.canvas, center - 48, 0, 96, 176, cell / 2 - 48, 30, 96, 176)
      if (stage) crack(brush, 30, 28, 1)
      if (stage === 2) crack(brush, 34, 36, -1)
      return brush.canvas
    }
    const fort: ArchitectureFrame[] = []
    const city: ArchitectureFrame[] = []
    const straight: ArchitectureFrame[] = []
    for (let kind = 0; kind < layout.city.length; kind++) {
      const slope = kind % 2 ? -1 : 1
      const post = kind >= 4 && kind < cityGate
      const open = kind === cityGate || kind === cityGate + 1
      for (let stage = 0; stage < 3; stage++) {
        const canvas = post ? tower(kind - 4, stage) : standing(kind < 4 ? 11 + kind : 19 + kind - cityGate, stage, slope)
        city.push({ ...cityTile(material, kind, stage), canvas })
        if (!stage) shadows.push(defenseShadow(layout.city[kind], canvas, open ? 'posts' : 'span', post ? 0 : slope))
      }
    }
    for (let kind = 0; kind < layout.fort.length; kind++) {
      const slope = kind % 2 ? -1 : 1
      const poses = fortPoses(material, kind)
      for (let stage = 0; stage < (kind < 9 ? 3 : 1); stage++) {
        const face = kind === 8 ? 0 : kind >= 9 ? -slope : slope
        const canvas = standing(kind, stage, kind === 8 ? 0 : slope)
        fort.push({ ...poses[stage], canvas })
        if (!stage) {
          shadows.push(defenseShadow(layout.fort[kind], canvas, kind === 8 ? 'corner' : kind >= 9 ? 'posts' : 'span', face))
          if (kind >= 9) shadows.push(defenseShadow(layout.doors[kind - 9], closed(canvas, face), 'span', face))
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
