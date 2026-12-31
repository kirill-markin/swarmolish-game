import { writeFile } from 'node:fs/promises'
import { sigils, sigilSize, sigilX } from '../src/rendering/magic-tiles.ts'
import { paintAbilities, pulse, pulseTile } from '../src/rendering/abilities.ts'
import { paintRange, reach, towerY } from '../src/rendering/bombard.ts'
import { paintRings, ring } from '../src/rendering/effects.ts'
import type { Brush } from '../src/rendering/masonry.ts'
import { paintOutpostEffects } from '../src/rendering/outposts.ts'
import { pixels, scaledBrushes } from '../src/rendering/pixels.ts'
import { paintShadows, shade } from '../src/rendering/shadows.ts'
import { abilityY, arrival, atlasWidth } from '../src/rendering/sheet.ts'
import { impact, paintFlashes } from '../src/rendering/soldier.ts'
import { materialize, paintSummon, summon } from '../src/rendering/summon.ts'
import { directions, tile } from '../src/rendering/troop.ts'
import { closeScale as scale, unitFrames, unitViews } from '../src/rendering/unit-sheet.ts'
import { paintVanish, vanishFrames, vanishRow } from '../src/rendering/vanish.ts'
import { battleArt } from './battle-art.ts'
import { packCells } from './pack-close.ts'

type Tile = { u: number, v: number, width: number, height: number }
type Strip = { tiles: Tile[], paint: (brush: Brush) => void }

function row(u: number, v: number, size: number, count: number) {
  return Array.from({ length: count }, (_, i) => ({ u: u + i * size, v, width: size, height: size }))
}

// Paint only the occupied strips of the native sheet. Retain the original UVs
// as keys for every pass, including actors and shadows shared by both races.
function page(name: string, strips: Strip[]) {
  let width = 0, height = 0
  const bands = strips.map(({ tiles, paint }) => {
    const left = Math.min(...tiles.map(t => t.u)), top = Math.min(...tiles.map(t => t.v))
    const w = Math.max(...tiles.map(t => t.u + t.width)) - left
    const h = Math.max(...tiles.map(t => t.v + t.height)) - top
    const y = height
    width = Math.max(width, w)
    height += h
    return { tiles, paint, left, top, y, w, h }
  })
  const sheet = pixels(width * scale, height * scale)
  const { ctx } = sheet
  ctx.scale(scale, scale)
  const brush = { ...sheet, ...scaledBrushes(ctx, scale) }
  const cells = bands.flatMap(({ tiles, paint, left, top, y, w, h }) => {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, y, w, h)
    ctx.clip()
    ctx.translate(-left, y - top)
    paint(brush)
    ctx.restore()
    return tiles.map(t => ({ x: (t.u - left) * scale, y: (t.v - top + y) * scale, width: t.width * scale, height: t.height * scale }))
  })
  if (cells.length > unitFrames * unitViews * 2) throw new RangeError('Too many effect frames on ' + name)
  const { canvas, layout } = packCells(sheet.canvas, name, cells)
  const table = strips.flatMap(s => s.tiles).flatMap(({ u, v }, i) => [u, v, ...layout.slice(i * 6, i * 6 + 6)])
  return { canvas, table }
}

export async function buildEffects(output: URL, save: (name: string, canvas: OffscreenCanvas) => Promise<void>) {
  const layout: Record<string, number[]> = {}
  async function bake(name: string, strips: Strip[]) {
    const { canvas, table } = page(name, strips)
    layout[name] = table
    await save('shared-' + name + '-architecture', canvas)
  }
  await bake('ground', [
    { tiles: row(reach.u, towerY, reach.size, 1), paint: paintRange },
    { tiles: [shade.shell], paint: paintShadows },
    { tiles: shade.vanish, paint: paintShadows },
    { tiles: shade.arrows, paint: paintShadows },
  ])
  const rings = Array.from({ length: ring.rows * 6 }, (_, i) => ({
    u: i % 6 * ring.width, v: ring.v + Math.floor(i / 6) * ring.height, width: ring.width, height: ring.height,
  }))
  await bake('strikes', [{ tiles: rings, paint: paintRings }])
  const abilities = [
    ...sigils.map(kind => ({ u: sigilX[kind], v: 0, width: sigilSize, height: sigilSize })),
    ...(['wideBrush', 'sappers'] as const).flatMap(kind =>
      Array.from({ length: pulse.frames }, (_, i) => ({ ...pulseTile(kind, i), width: pulse.size, height: pulse.size }))),
  ]
  await bake('combat', [
    { tiles: abilities.map(t => ({ ...t, v: abilityY + t.v })), paint: brush => paintAbilities(brush, abilityY) },
    ...await battleArt(scale),
    { tiles: row(impact.u, impact.v, impact.size, impact.frames), paint: paintFlashes },
    { tiles: row(arrival.u, arrival.v, arrival.size, arrival.frames), paint: paintOutpostEffects },
  ])
  await bake('vanish', [{
    tiles: Array.from({ length: vanishFrames }, (_, frame) =>
      row(atlasWidth - directions * tile, vanishRow(frame), tile, directions)).flat(),
    paint: brush => paintVanish(brush, directions, atlasWidth),
  }, {
    tiles: [summon.v, summon.v + summon.size].flatMap(v => row(summon.u, v, summon.size, materialize.length)),
    paint: paintSummon,
  }])
  await writeFile(new URL('shared-architecture.json', output), JSON.stringify(layout))
}
