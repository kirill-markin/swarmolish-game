import type { TerrainDepth } from './atlas-depth.ts'
import { fortArt, slopeShadows } from './fort-art.ts'
import { materialFor } from '../content/materials.ts'
import { fortMaterial, projection, siteMaterial, siteSpec, type Level, type Point } from '../world.ts'
import { gateHeight, rampartFrames, sideBase, wallBase, wallTile } from './rampart.ts'
import { siteFrames, siteSails } from './sheet.ts'
import { shade, siteShadow, type Shadow } from './shadows.ts'
import { keepFrames } from './soldier.ts'

export type Settlement = Pick<Level, 'race' | 'buildings' | 'towers' | 'fort'> & { id: number, x: number, y: number }

export function settlementArt(level: Settlement, sheet: ImageBitmap) {
  const row = (y: number) => Math.round(y * projection)
  const sprites: { u: number, v: number, w: number, h: number, x: number, y: number, depth: number }[] = []
  function add(u: number, v: number, w: number, h: number, x: number, y: number, depth: number) {
    sprites.push({ u, v, w, h, x, y, depth })
  }
  function shadow(x: number, y: number, { u, v, width, height, left, top }: Shadow) {
    add(u, v, width, height, x - left, y - top, -Infinity)
  }
  const { buildings, towers, fort } = level
  if (fort) {
    const wallArt = materialFor(fortMaterial(level.race, fort, 'rampart')).art
    const gateArt = materialFor(fortMaterial(level.race, fort, 'gate')).art
    const pieces = fortArt(fort, buildings[fort.keep], wallArt, gateArt)
    if (pieces.length) {
      for (const { x, y, frames, kind } of pieces) {
        const at = row(y)
        const { u, v } = frames[0]
        if (kind < 8) shadow(x, at, slopeShadows[kind % 2])
        add(u, v, 64, 64, x - 32, at - 48, at + (kind >= 8 ? 12 : 4))
      }
    } else {
      const wall = rampartFrames(wallArt), gate = rampartFrames(gateArt)
      for (const { x, y, vertical } of fort.walls) {
        const at = row(y)
        shadow(x, at, vertical ? shade.side : shade.wall)
        add(wall.u, wall.wall + Number(vertical) * wallTile, wallTile, wallTile,
          x - 32, at - 40, at + (vertical ? sideBase : wallBase))
      }
      const { x, y } = fort.gate
      const at = row(y)
      shadow(x, at, shade.gate)
      add(gate.u, gate.gate + gateHeight, wallTile, wallTile - gateHeight, x - 32, at + wallBase, at + wallBase)
      add(gate.u, gate.gate, wallTile, gateHeight, x - 32, at - 40, at + wallBase)
    }
  }
  for (const [index, { x, y }] of [...buildings, ...towers].entries()) {
    const { art: recipe, radius } = siteSpec(level, index)
    const { art } = materialFor(siteMaterial(level, index))
    const { u, v } = recipe === 'keep' ? keepFrames(art) : siteFrames(recipe, art)
    const at = row(y)
    shadow(x, at, siteShadow(recipe, radius))
    add(u, v, 144, 152, x - 72, at - 115, at + 8)
    const sails = siteSails(recipe, level.race)
    if (sails) {
      const { u, v, size } = sails
      add(u, v, size, size, x + sails.dx - size / 2, at + sails.dy - size / 2, at + 8)
    }
  }
  // Most of a battlefield is empty. Allocate only the rectangle covered by sprites.
  const left = Math.floor(Math.min(...sprites.map(s => s.x)))
  const top = Math.floor(Math.min(...sprites.map(s => s.y)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(Math.max(...sprites.map(s => s.x + s.w))) - left
  canvas.height = Math.ceil(Math.max(...sprites.map(s => s.y + s.h))) - top
  canvas.className = 'world-buildings'
  canvas.style.left = level.x + left + 'px'
  canvas.style.top = row(level.y) + top + 'px'
  const ctx = canvas.getContext('2d')!
  const origin = row(level.y)
  ctx.translate(-level.x - left, -origin - top)
  sprites.sort((a, b) => a.depth - b.depth)
  let sampled: { x: number, y: number, opaque: boolean } | undefined
  function covers(point: Point) {
    if (canvas.hidden) return false
    const x = Math.floor(point.x - level.x - left), y = Math.floor(point.y - origin - top)
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return false
    if (!sampled || sampled.x !== x || sampled.y !== y) {
      sampled = { x, y, opaque: !!ctx.getImageData(x, y, 1, 1).data[3] }
    }
    return sampled.opaque
  }
  function draw(terrain: TerrainDepth) {
    sampled = undefined
    ctx.clearRect(level.x + left, origin + top, canvas.width, canvas.height)
    for (const { u, v, w, h, x, y, depth } of sprites) {
      const px = level.x + x, py = origin + y
      const clip = terrain(px, py, w, h, origin + depth)
      if (clip) {
        ctx.save()
        ctx.clip(clip, 'evenodd')
      }
      ctx.drawImage(sheet, u, v, w, h, px, py, w, h)
      if (clip) ctx.restore()
    }
  }
  return { canvas, draw, covers }
}
