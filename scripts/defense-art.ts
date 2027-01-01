import { bottomRows, contactStrip } from '../src/rendering/contact.ts'
import { defenseShadows } from '../src/rendering/shadows.ts'
import { defenseShadow } from './structure-shadows.ts'
import type { artwork } from './art.ts'
import { materialRecipes } from '../src/content/materials.ts'
import { cityGate, cityTile, firingPost, gatePanel } from '../src/rendering/city-art.ts'
import { crack, fragment, rubbleContact } from '../src/rendering/damage.ts'
import { fortPoses } from '../src/rendering/fort-art.ts'
import { gateSize, gateTop, openGate, slidingPanel, slidingShadow } from '../src/rendering/gate-motion.ts'
import type { Brush } from '../src/rendering/masonry.ts'
import { pixels, random } from '../src/rendering/pixels.ts'
import { gateHeight, rampartFrames, rubble, straightTile, wallSlope, wallTile } from '../src/rendering/rampart.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import { placeGuard } from './parapet.ts'
import type { ArchitectureFrame } from './architecture.ts'
import { registerSpan } from './architecture-offsets.ts'

const cell = wallTile * scale

// Each half retracts behind its own post along the ground axis. Unlatch the
// central padlock before sliding, so it never separates into two half-locks.
function slide(source: OffscreenCanvas, slope: number, bastion: boolean, frame: number) {
  const size = gateSize * scale
  const { ctx, canvas } = pixels(size, size)
  // The deep rampart footing must stop inside the jamb, before it can
  // stick out below a raised round tower as the wall withdraws.
  const half = bastion ? 40 : slope ? 54 : 76
  const gap = Math.round(half * frame / openGate / 2) * 2
  const travel = gap - (bastion ? 0 : 10)
  const width = half - gap
  for (const sign of [-1, 1]) {
    const x = sign === -1 ? -half : gap
    const y = (gateTop - 48) * scale + sign * travel * slope * wallSlope
    ctx.drawImage(source, cell / 2 + x - sign * travel, 0, width, cell, size / 2 + x, y, width, cell)
  }
  // Rim the newly exposed inner edges, catching light on the right leaf.
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = '#301929'
  ctx.fillRect(size / 2 - gap - 2, 0, 2, size)
  ctx.fillRect(size / 2 + gap, 0, 2, size)
  ctx.fillStyle = '#ffd49891'
  ctx.fillRect(size / 2 + gap + 2, 0, 2, size)
  return canvas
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

export function* defenseArt({ race, walls, gateposts, guards }: Awaited<ReturnType<typeof artwork>>) {
  const panels: ArchitectureFrame[] = []
  const shadows: ArchitectureFrame[] = []
  const leaves: ArchitectureFrame[] = []
  const firing: ArchitectureFrame[] = []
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
    function standing(slot: number, stage: number, slope: number, shot?: number) {
      const guard = guards[slot - 4]
      const brush = slot === 30 ? sourceTile(slot, slope + 1) : tile(guard ? slot - 4 : slot)
      for (let i = 0; i < stage; i++) {
        const x = (i ? -1 : 1) * (slot === 24 ? 3 : 5)
        const y = (slot === 23 || slot === 24 || slot === 31 ? 40 : 48) + Math.round(x * slope * wallSlope)
        crack(brush, 32 + x, y - 16, i ? -1 : 1)
        if (slot < 4 || (slot >= 11 && slot < 15) || slot === 23 || slot === 31) {
          brush.ctx.clearRect((30 + x) * scale, 0, 4 * scale, (y - 16) * scale)
        }
      }
      if (guard) placeGuard(brush.ctx, slot - 4, shot === undefined ? guard : { canvas: guard.firing[shot], feet: guard.feet })
      return brush.canvas
    }
    function post(ctx: OffscreenCanvasRenderingContext2D, row: number, x: number, bottom: number) {
      const col = (race === 'humans' ? 0 : 2) + Number(material === 'wood')
      ctx.drawImage(gateposts, col * 72, row * 176, 72, 176, x - 36, bottom - 176, 72, 176)
    }
    function pair(slope: number, row: number, stage: number) {
      const brush = pixels(cell, cell)
      const spacing = slope ? 14 : 22
      for (const sign of [-1, 1]) {
        const x = 32 + sign * spacing
        const base = (slope ? 48 : 40) + sign * spacing * slope * wallSlope
        post(brush.ctx, row, x * scale, (base + 3) * scale)
        if (stage >= (sign > 0 ? 1 : 2)) crack(brush, x, base - 16, -sign)
      }
      return brush.canvas
    }
    function single(row: number, stage: number) {
      const brush = pixels(cell, cell)
      post(brush.ctx, row, cell / 2, 51 * scale)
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
      const gate = kind >= cityGate
      for (let stage = 0; stage < 3; stage++) {
        const canvas = gate ? pair(slope, Number(kind >= cityGate + 2), stage)
          : post ? single(kind - 4, stage) : standing(11 + kind, stage, slope)
        city.push({ ...cityTile(material, kind, stage), canvas })
        if (!stage) shadows.push(defenseShadow(layout.city[kind], canvas, gate ? 'posts' : 'span', post ? 0 : slope))
      }
    }
    for (let kind = 0; kind < layout.fort.length; kind++) {
      const slope = kind % 2 ? -1 : 1
      const poses = fortPoses(material, kind)
      for (let stage = 0; stage < (kind < 9 ? 3 : 1); stage++) {
        const face = kind === 8 ? 0 : kind >= 9 ? -slope : slope
        const canvas = kind >= 9 ? pair(face, 0, stage) : standing(kind, stage, face)
        fort.push({ ...poses[stage], canvas })
        if (kind >= 4 && kind < 8) for (const shot of [0, 1]) {
          firing.push({ ...firingPost(material, kind - 4, stage, shot), canvas: standing(kind, stage, slope, shot) })
        }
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
    // The bottom of this cell holds the path arrows, which cast no shadow.
    const posts = pixels(cell, gateHeight * scale)
    posts.ctx.drawImage(pair(0, 0, 0), 0, 0)
    for (const slope of [-1, 0, 1]) {
      const towers = slope ? pair(slope, 0, 0) : posts.canvas
      for (const bastion of slope ? [false, true] : [false]) {
        for (let stage = 0; stage < 3; stage++) {
          if (!bastion && tier && stage) continue
          const panel = standing(bastion ? Number(slope < 0) : 30, stage, slope)
          for (let frame = 1; frame < openGate; frame++) {
            const canvas = slide(panel, slope, bastion, frame)
            if (bastion || !tier) leaves.push({ ...slidingPanel(slope, bastion ? material : undefined, stage, frame), canvas })
            if (stage) continue
            const joined = pixels(cell, cell)
            joined.ctx.drawImage(canvas, (cell - canvas.width) / 2, ((slope ? 48 : 40) - gateTop) * scale)
            joined.ctx.drawImage(towers, 0, 0)
            shadows.push(defenseShadow(slidingShadow(slope, material, bastion, frame), joined.canvas, slope ? 'span' : 'closed', slope))
          }
        }
      }
    }
    shadows.push(defenseShadow(layout.gate, posts.canvas, 'gate', 0))
    shadows.push(defenseShadow(layout.doors[2], closed(posts.canvas, 0), 'closed', 0))
    const gateTile = tile(25)
    for (const [y, h] of [[0, gateHeight], [gateHeight, wallTile - gateHeight]]) {
      const sprite = pixels(cell, h * scale)
      sprite.ctx.drawImage(y ? gateTile.canvas : posts.canvas, 0, -y * scale)
      straight.push({ u, v: gate + y, canvas: sprite.canvas })
    }
    yield { name: 'fort-' + material, frames: fort }
    yield { name: 'city-' + material, frames: city }
    yield { name: 'straight-' + material, frames: straight }
  }
  yield { name: 'panels', frames: panels }
  yield { name: 'sliding-gates', frames: leaves }
  yield { name: 'firing-posts', frames: firing }
  yield { name: 'defense-shadows', frames: shadows }
}
