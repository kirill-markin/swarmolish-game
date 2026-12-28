import { materialFor } from '../content/materials.ts'
import { fortMaterial, projection, siteMaterial, siteSpec, type Level } from '../world.ts'
import { gateHeight, rampartFrames, sideBase, wallBase, wallTile } from './rampart.ts'
import { siteFrames, siteSails } from './sheet.ts'
import { shade, siteShadow, type Shadow } from './shadows.ts'
import { keepFrames } from './soldier.ts'

export function settlementArt(level: Level, sheet: ImageBitmap) {
  const canvas = document.createElement('canvas')
  canvas.width = level.width + 288
  canvas.height = 2 * Math.ceil(level.height * projection / 2) + 288
  const ctx = canvas.getContext('2d')!
  const cx = canvas.width / 2, cy = canvas.height / 2
  const row = (y: number) => Math.round(y * projection)
  const sprites: { source: CanvasImageSource, u: number, v: number, w: number, h: number, x: number, y: number, depth: number }[] = []
  function add(source: CanvasImageSource, u: number, v: number, w: number, h: number, x: number, y: number, depth: number) {
    sprites.push({ source, u, v, w, h, x, y, depth })
  }
  function shadow(x: number, y: number, { u, v, width, height, left, top }: Shadow) {
    ctx.drawImage(sheet, u, v, width, height, cx + x - left, cy + y - top, width, height)
  }
  const { buildings, towers, fort } = level
  if (fort) {
    const wall = rampartFrames(materialFor(fortMaterial(level.race, fort, 'rampart')).art)
    const gate = rampartFrames(materialFor(fortMaterial(level.race, fort, 'gate')).art)
    for (const { x, y, vertical } of fort.walls) {
      const at = row(y)
      shadow(x, at, vertical ? shade.side : shade.wall)
      add(sheet, wall.u, wall.wall + Number(vertical) * wallTile, wallTile, wallTile,
        x - 32, at - 40, at + (vertical ? sideBase : wallBase))
    }
    const { x, y } = fort.gate
    const at = row(y)
    shadow(x, at, shade.gate)
    add(sheet, gate.u, gate.gate + gateHeight, wallTile, wallTile - gateHeight, x - 32, at + wallBase, at + wallBase)
    add(sheet, gate.u, gate.gate, wallTile, gateHeight, x - 32, at - 40, at + wallBase)
  }
  for (const [index, { x, y }] of [...buildings, ...towers].entries()) {
    const { art: recipe, radius } = siteSpec(level, index)
    const { art } = materialFor(siteMaterial(level, index))
    const { u, v } = recipe === 'keep' ? keepFrames(art) : siteFrames(recipe, art)
    const at = row(y)
    shadow(x, at, siteShadow(recipe, radius))
    add(sheet, u, v, 144, 152, x - 72, at - 115, at + 8)
    const sails = siteSails(recipe, level.race)
    if (sails) {
      const { u, v, size } = sails
      add(sheet, u, v, size, size, x - size / 2, at - 44 - size / 2, at + 8)
    }
  }
  for (const { source, u, v, w, h, x, y } of sprites.sort((a, b) => a.depth - b.depth)) {
    ctx.drawImage(source, u, v, w, h, cx + x, cy + y, w, h)
  }
  return canvas
}
