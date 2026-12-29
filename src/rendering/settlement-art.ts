import type { PropBlock } from '../generation/neighborhood.ts'
import { propFrame, propHeight, propWidth, sceneryScale } from './prop-layout.ts'
import type { TerrainDepth } from './atlas-depth.ts'
import { createDefenses } from './defenses.ts'
import type { SiteRecipe } from '../content/building-art.ts'
import { materialFor, type MaterialRecipe } from '../content/materials.ts'
import { projection, siteMaterial, siteSpec, type BuildingCondition, type GameSnapshot, type Level, type Point } from '../world.ts'
import { damageStage, towerFrames } from './damage.ts'
import { siteDamageX, siteFrames, siteFrameWidth, siteHeight, siteSails } from './sheet.ts'
import { siteShadow, type Shadow } from './shadows.ts'
import { keepFrames } from './soldier.ts'

export type Settlement = Pick<Level, 'width' | 'height' | 'race' | 'buildings' | 'towers' | 'fort' | 'cityWall'> & {
  id: number, x: number, y: number, props?: readonly PropBlock[]
}

type Preview = BuildingCondition | 'captured' | undefined
const row = (y: number) => Math.round(y * projection)

export function previewState(frame: GameSnapshot): BuildingCondition | undefined {
  if (!frame.hp.length || (!frame.wallRevision && !frame.hits)) return
  const { sessionId, hp, wallHp, keepGate, cityWall } = frame
  return { sessionId, hp, wallHp, keepGate, cityWall }
}

export function settlementPreviews(owned: Iterable<number>, invalidate: (id: number) => void) {
  // Ownership is saved immediately, but the map presents captures only after inspection.
  const states = new Map<number, BuildingCondition | 'captured'>()
  for (const id of owned) states.set(id, 'captured')

  function update(id: number, state: Preview) {
    if (state) states.set(id, state)
    else if (!states.delete(id)) return
    invalidate(id)
  }

  function live(id: number, frame: GameSnapshot) {
    if (states.get(id) !== 'captured') update(id, previewState(frame))
  }

  function present(site: number, snapshot: GameSnapshot) {
    if (snapshot.departed) for (const [id, state] of snapshot.departed) {
      if (states.get(id) !== 'captured') update(id, state)
    }
    if (!snapshot.neighbors) return live(site, snapshot)
    if (snapshot.district !== undefined) live(snapshot.district, snapshot)
    for (const { id, frame } of snapshot.neighbors) live(id, frame)
  }

  return { present, capture: (id: number) => update(id, 'captured'), get: (id: number) => states.get(id) }
}

function previewFrame(recipe: SiteRecipe | 'keep', art: MaterialRecipe, hp: number, stage: number) {
  if (recipe === 'keep') {
    const keep = keepFrames(art)
    if (!hp) return keep.collapse.at(-1)!
    return stage ? { u: keep.u + (stage - 1) * siteFrameWidth, v: keep.damage } : keep
  }
  const { u, v } = siteFrames(recipe, art)
  if (!hp) return { u: u + (towerFrames - 1) * siteFrameWidth, v }
  return { u: stage ? u + siteDamageX + (stage - 1) * siteFrameWidth : u, v }
}

export function settlementSprites(level: Settlement, state: Preview) {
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
  for (const [index, { x, y, maxHp }] of [...buildings, ...towers].entries()) {
    const { art: recipe, radius } = siteSpec(level, index)
    const { art } = materialFor(siteMaterial(level, index))
    const hp = state === 'captured' ? 0 : state?.hp[index] ?? maxHp
    const at = row(y)
    const stage = damageStage(hp, maxHp)
    const { u, v } = previewFrame(recipe, art, hp, stage)
    if (hp) shadow(x, at, siteShadow(recipe, radius))
    add(u, v, siteFrameWidth, siteHeight, x - 72, at - 115, hp ? at + 8 : -Infinity)
    const sails = siteSails(recipe, level.race)
    if (sails && stage < 3) {
      const { u, v, size } = sails
      add(u, v, size, size, x + sails.dx - size / 2, at + sails.dy - size / 2, at + 8)
    }
  }
  return sprites.sort((a, b) => a.depth - b.depth)
}

export function settlementArt(level: Settlement, sheet: ImageBitmap, state: Preview) {
  const sprites = settlementSprites(level, state)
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
