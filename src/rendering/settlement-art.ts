import type { PropBlock } from '../generation/neighborhood.ts'
import { propFrame, propHeight, propWidth, sceneryScale } from './prop-layout.ts'
import type { TerrainDepth } from './atlas-depth.ts'
import { createDefenses, type DefenseState } from './defenses.ts'
import { materialFor } from '../content/materials.ts'
import { projection, siteMaterial, siteSpec, type Level, type Point } from '../world.ts'
import { siteFrames, siteSails } from './sheet.ts'
import { siteShadow, type Shadow } from './shadows.ts'
import { keepFrames } from './soldier.ts'

export type Settlement = Pick<Level, 'width' | 'height' | 'race' | 'buildings' | 'towers' | 'fort' | 'cityWall'> & {
  id: number, x: number, y: number, props?: readonly PropBlock[]
}

export function settlementArt(level: Settlement, sheet: ImageBitmap, state: DefenseState | 'captured' | undefined) {
  const row = (y: number) => Math.round(y * projection)
  const sprites: { u: number, v: number, w: number, h: number, x: number, y: number, depth: number }[] = []
  function add(u: number, v: number, w: number, h: number, x: number, y: number, depth: number) {
    sprites.push({ u, v, w, h, x, y, depth })
  }
  function shadow(x: number, y: number, { u, v, width, height, left, top }: Shadow) {
    add(u, v, width, height, x - left, y - top, -Infinity)
  }
  for (const block of level.props ?? []) {
    for (const prop of block.props) {
      const { x, y, u, v, feet } = propFrame(prop)
      add(u, v, propWidth, propHeight, x, y, feet)
    }
  }
  const { buildings, towers } = level
  if (level.fort || level.cityWall) {
    createDefenses(level).draw(undefined, state, 0, true, shadow,
      (_, x, y, u, v, w, h, depth) => add(u, v, w, h, x, y, depth ?? -Infinity))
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
  ctx.imageSmoothingEnabled = false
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
      const scale = sceneryScale(u, v)
      ctx.drawImage(sheet, u, v, w * scale, h * scale, px, py, w, h)
      if (clip) ctx.restore()
    }
  }
  return { canvas, draw, covers }
}
