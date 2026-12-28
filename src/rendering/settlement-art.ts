import { materialFor } from '../content/materials.ts'
import { fortMaterial, projection, siteMaterial, siteSpec, type Level } from '../world.ts'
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
    const wall = rampartFrames(materialFor(fortMaterial(level.race, fort, 'rampart')).art)
    const gate = rampartFrames(materialFor(fortMaterial(level.race, fort, 'gate')).art)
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
      add(u, v, size, size, x - size / 2, at - 44 - size / 2, at + 8)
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
  for (const { u, v, w, h, x, y } of sprites.sort((a, b) => a.depth - b.depth)) {
    ctx.drawImage(sheet, u, v, w, h, x - left, y - top, w, h)
  }
  return { canvas, left, base: top + canvas.height }
}
