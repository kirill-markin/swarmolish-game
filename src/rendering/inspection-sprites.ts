import type { Race } from '../content/races.ts'
import { sceneryScale } from './prop-layout.ts'
import type { Point } from '../world.ts'
import { backgroundDepth, type DistrictFrame, type SceneFrame } from './frame.ts'
import type { MacroCamera, MacroType } from './macro-unit-cache.ts'
import { teamCount, unitTransforms } from './unit-effects.ts'
import { fieldArt, unitFrame, unitPageWidth, type FieldArt } from './unit-sheet.ts'
import { reach, towerY } from './bombard.ts'
import { landscapeY } from './sheet.ts'

export type Paint = (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, view: MacroCamera) => void
export type PresentedBody = { body: Body, paint: Paint }
export type Sprite = Point & { image: ImageBitmap, u: number, v: number, width: number, height: number, scale: number }
export type CloseSprite = Sprite & { weight: number }
export type Body = {
  race: Race, art: FieldArt
  district?: number, target: number, countryId?: number, spawnedAt?: number
  feet: Point, depth: number, team: number, opacity: number
  frame: number, direction: number, running: boolean, sprite: Sprite, elapsed: number
}

export function military(body: Body): body is Body & MacroType {
  return body.art !== 'civilian'
}

export function visible(sprite: Sprite, camera: MacroCamera, width: number, height: number) {
  return sprite.x + sprite.width / sprite.scale > camera.x && sprite.x < camera.x + width / camera.zoom &&
    sprite.y + sprite.height / sprite.scale > camera.y && sprite.y < camera.y + height / camera.zoom
}

export function drawSprite(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, sprite: Sprite, camera: MacroCamera) {
  const { image, u, v, width, height, scale, x, y } = sprite
  const z = camera.zoom
  ctx.drawImage(image, u, v, width, height, (x - camera.x) * z, (y - camera.y) * z, width * z / scale, height * z / scale)
}

// Mix premultiplied samples on the packed grid, independently of camera zoom.
// Reuse one sprite-sized surface for both the screen and one-pixel picks.
export function spriteBlend() {
  let mix: OffscreenCanvasRenderingContext2D | undefined
  return (ctx: Parameters<Paint>[0], base: Sprite, fine: CloseSprite, view: MacroCamera) => {
    const { x, y, width, height } = base
    const w = width * fine.scale, h = height * fine.scale
    mix ??= new OffscreenCanvas(w, h).getContext('2d')!
    if (mix.canvas.width < w) mix.canvas.width = w
    if (mix.canvas.height < h) mix.canvas.height = h
    mix.imageSmoothingEnabled = false
    mix.clearRect(0, 0, w, h)
    const grid = { x, y, zoom: fine.scale }
    mix.globalAlpha = 1 - fine.weight
    drawSprite(mix, base, grid)
    mix.globalCompositeOperation = 'lighter'
    mix.globalAlpha = fine.weight
    drawSprite(mix, fine, grid)
    mix.globalCompositeOperation = 'source-over'
    const z = view.zoom
    ctx.drawImage(mix.canvas, 0, 0, w, h, (x - view.x) * z, (y - view.y) * z, width * z, height * z)
  }
}

type Units = readonly (ImageBitmap | undefined)[]
export type Building = Sprite & { depth: number, slope: number }

function district(layer: DistrictFrame, index: number) {
  return index < layer.countryStart || !layer.targets[index] ? layer.id : undefined
}

function countryId(layer: DistrictFrame, index: number) {
  return index >= layer.countryStart && layer.targets[index] ? layer.countryIds[index - layer.countryStart] : undefined
}

function spawnedAt(layer: DistrictFrame, target: number) {
  return target < 0 ? layer.guards[-target - 1].spawnedAt : undefined
}

function captureBody(origin: Point, units: Units, upload: Float32Array, offset: number, layer: DistrictFrame, index: number): Body {
  const pose = layer.poses[index]
  const x = origin.x + upload[offset], y = origin.y + upload[offset + 1]
  const direction = pose & 15, frame = pose >> 4 & 15, running = !!(pose & 256)
  const art = fieldArt[pose >> 9]
  const { left, feet, width, height } = unitFrame(art, direction, frame)
  const page = Math.floor(upload[offset + 2] / unitPageWidth)
  const u = upload[offset + 2] - page * unitPageWidth, v = upload[offset + 3]
  const target = layer.targets[index]
  const style = upload[offset + 7] + 1
  return { district: district(layer, index), target, countryId: countryId(layer, index), spawnedAt: spawnedAt(layer, target),
    depth: origin.y + upload[offset + 6], team: style % teamCount - 1, opacity: unitTransforms[Math.floor(style / teamCount)][3],
    race: page === 1 ? 'humans' : 'demons', art, direction, frame, running, elapsed: 0,
    feet: { x: x + left, y: y + feet }, sprite: { image: units[page - 1]!, x, y, u, v, width, height, scale: 1 } }
}

// Capture the submitted body, including passing arcs, elevated feet, the starter
// sheet's local coordinates and the exact stable depth order across districts.
export function captureBodies(scene: SceneFrame, origin: Point, units: Units, screen?: MacroCamera) {
  const { layers, starts, owners, order, count, actors, upload } = scene
  const bodies: Body[] = []
  for (let i = 0; i < count; i++) {
    const index = order[i], owner = owners[index], layer = layers[owner]
    const local = index - starts[owner]
    if (!layer.targets[local] && fieldArt[layer.poses[local] >> 9] !== 'civilian') continue
    const offset = actors + i * 8
    const x = origin.x + upload[offset], y = origin.y + upload[offset + 1]
    if (screen && (x + upload[offset + 4] <= screen.x || y + upload[offset + 5] <= screen.y ||
      x >= screen.x + innerWidth / screen.zoom || y >= screen.y + innerHeight / screen.zoom)) continue
    bodies.push(captureBody(origin, units, upload, offset, layer, local))
  }
  return bodies
}

export function captureBuildings({ layers }: Pick<SceneFrame, 'layers'>, origin: Point) {
  const sprites: Building[] = []
  for (const { instances, sceneryStart, overlayStart, sheet } of layers) {
    for (let i = sceneryStart; i < overlayStart; i += 8) {
      // The atlas already includes uprights like trees and mountains.
      if (instances[i + 3] >= landscapeY || instances[i + 2] === reach.u && instances[i + 3] === towerY) continue
      const scale = sceneryScale(instances[i + 2], instances[i + 3])
      const style = instances[i + 7]
      sprites.push({ image: sheet, slope: 2 * (style - Math.round(style)), x: origin.x + instances[i], y: origin.y + instances[i + 1],
        u: instances[i + 2], v: instances[i + 3], width: instances[i + 4] * scale, height: instances[i + 5] * scale,
        depth: instances[i + 6] === backgroundDepth ? -Infinity : origin.y + instances[i + 6], scale })
    }
  }
  return sprites
}

// Each frozen pose lives in the cell of its top-left corner. Expand the
// query by the largest captured sprite so even a clipped wing remains visible.
export function frozenBodies(layers: DistrictFrame[], origin: Point, units: Units, featured?: Body) {
  type FrozenPose = { layer: DistrictFrame, index: number, order: number, body?: Body }
  const size = 64
  const cells = new Map<string, FrozenPose[]>()
  let width = 0, height = 0, order = 0
  for (const layer of layers) {
    const { staged, targets, count } = layer
    for (let i = 0; i < count; i++) {
      if (!targets[i] && fieldArt[layer.poses[i] >> 9] !== 'civilian') continue
      const x = Math.floor(staged[i * 8] / size), y = Math.floor(staged[i * 8 + 1] / size)
      width = Math.max(width, staged[i * 8 + 4])
      height = Math.max(height, staged[i * 8 + 5])
      const key = x + ',' + y
      let cell = cells.get(key)
      if (!cell) cells.set(key, cell = [])
      // Cropping changes local indices. Country targets are tool slots shared by many units.
      const same = featured && featured.district === district(layer, i) && featured.target === targets[i] &&
        featured.countryId === countryId(layer, i) && featured.spawnedAt === spawnedAt(layer, targets[i])
      cell.push({ layer, index: i, order: order++, body: same ? featured : undefined })
    }
  }
  return (view: MacroCamera) => {
    const x = view.x - origin.x, y = view.y - origin.y
    const right = x + innerWidth / view.zoom, bottom = y + innerHeight / view.zoom
    const shown: FrozenPose[] = []
    for (let row = Math.floor((y - height) / size); row * size < bottom; row++) {
      for (let col = Math.floor((x - width) / size); col * size < right; col++) {
        for (const record of cells.get(col + ',' + row) ?? []) {
          const { layer: { staged }, index } = record
          const i = index * 8
          if (staged[i] < right && staged[i + 1] < bottom &&
            staged[i] + staged[i + 4] > x && staged[i + 1] + staged[i + 5] > y) shown.push(record)
        }
      }
    }
    shown.sort((a, b) => a.layer.feet[a.index] - b.layer.feet[b.index] || a.order - b.order)
    return shown.map(record => {
      const { layer, index } = record
      return record.body ??= captureBody(origin, units, layer.staged, index * 8, layer, index)
    })
  }
}
