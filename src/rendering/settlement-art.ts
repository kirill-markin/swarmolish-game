import type { PreviewDetail } from './preview-detail.ts'
import { closeScale } from './unit-sheet.ts'
import type { PropBlock } from '../generation/neighborhood.ts'
import type { Ornament } from '../content/ornaments.ts'
import { propFrame, propHeight, propWidth } from './prop-layout.ts'
import type { TerrainDepth } from './atlas-depth.ts'
import { wallDepthLimit, wallSlope, wallTile } from './rampart.ts'
import { buildingProfile, profilePoints, propProfile, sailProfile } from './foundations.ts'
import { contactOffset } from './contact-profile.ts'
import { createDefenses } from './defenses.ts'
import { materialFor } from '../content/materials.ts'
import { projection, siteMaterial, siteSpec, type BuildingCondition, type GameSnapshot, type Level, type View } from '../world.ts'
import { damageStage } from './damage.ts'
import { siteSails } from './sheet.ts'
import { siteShadow, type Shadow } from './shadows.ts'
import { standingFrame, collapseFrame } from './site-art.ts'

export type Settlement = Pick<Level, 'width' | 'height' | 'race' | 'buildings' | 'towers' | 'fort' | 'cityWall'> & {
  id: number, x: number, y: number, props?: readonly PropBlock[], ornaments?: readonly Ornament[]
}

// All tiles for a settlement share this layout. A late tile must not undo a hit or its rollback.
export function districtArt(layout: Settlement, sheet: ImageBitmap, revision: number) {
  function refresh(next: Settlement, version: number) {
    if (version <= revision) return false
    revision = version
    const before = layout.props ?? [], after = next.props ?? []
    const old = layout.ornaments ?? [], ornaments = next.ornaments ?? []
    const sameOrnaments = old.length === ornaments.length && old.every(({ x, y, species, variant }, i) =>
      ornaments[i].x === x && ornaments[i].y === y && ornaments[i].species === species && ornaments[i].variant === variant)
    if (sameOrnaments && before.length === after.length && before.every(({ props }, i) => {
      const current = after[i].props
      return props.length === current.length && props.every(({ x, y, kind, variant }, j) =>
        x === current[j].x && y === current[j].y && kind === current[j].kind && variant === current[j].variant)
    })) return false
    layout = next
    return true
  }
  return { get layout() { return layout }, sheet, refresh }
}

type Preview = BuildingCondition | 'captured' | undefined
const row = (y: number) => Math.round(y * projection)

export function previewState(frame: GameSnapshot): BuildingCondition | undefined {
  if (!frame.hp.length || (!frame.wallRevision && !frame.hits)) return
  const { sessionId, hp, wallHp, keepGate, cityWall } = frame
  return { sessionId, hp, wallHp, keepGate, cityWall }
}

export function settlementPreviews(owned: Iterable<number>, invalidate: (id: number) => void) {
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

  function restore(saved: ReadonlyMap<number, BuildingCondition>) {
    for (const [id, state] of saved) if (!states.has(id)) states.set(id, state)
  }

  return { present, restore, capture: (id: number) => update(id, 'captured'), rebuild: (id: number) => update(id, undefined), get: (id: number) => states.get(id) }
}

type Profile = { rows: Float32Array, min: number, max: number }
type Sprite = { u: number, v: number, w: number, h: number, x: number, y: number, depth: number, profile?: Profile, order: number, strip?: number }

// Sample once per drawing on the native terrain grid. Most sprites remain one canvas draw.
const foundations = new Map<number, Profile>()
const walls = new Map<number, Profile>()

function profile(rows: Float32Array) {
  return { rows, min: Math.min(...rows), max: Math.max(...rows) }
}

function foundation(id: number) {
  const cached = foundations.get(id)
  if (cached) return cached
  const points = profilePoints(id)
  const rows = new Float32Array(points[points.length - 2])
  for (let x = 0; x < rows.length; x++) rows[x] = contactOffset(points, x + .5)
  const shape = profile(rows)
  foundations.set(id, shape)
  return shape
}

function wall(slope: number) {
  const cached = walls.get(slope)
  if (cached) return cached
  const rows = new Float32Array(wallTile)
  for (let x = 0; x < wallTile; x++) {
    rows[x] = slope * wallSlope * Math.max(-wallDepthLimit, Math.min(wallDepthLimit, x + .5 - wallTile / 2))
  }
  const shape = profile(rows)
  walls.set(slope, shape)
  return shape
}

function depthAt(sprite: Sprite, x: number) {
  return sprite.depth + (sprite.profile ? sprite.profile.rows[x - sprite.x + (sprite.strip ?? 0)] : 0)
}

function behind(a: Sprite, b: Sprite, x: number) {
  return (depthAt(a, x) - depthAt(b, x) || a.order - b.order) < 0
}

// Split only where overlapping foundations exchange order, including at ties.
function depthStrips(sprites: Sprite[]) {
  const solid = sprites.filter(s => s.depth !== -Infinity).sort((a, b) => a.x - b.x)
  const cuts = new Map<Sprite, Set<number>>()
  for (const [i, a] of solid.entries()) {
    const min = a.depth + (a.profile?.min ?? 0), max = a.depth + (a.profile?.max ?? 0)
    for (let j = i + 1; j < solid.length && solid[j].x < a.x + a.w; j++) {
      const b = solid[j]
      if (max < b.depth + (b.profile?.min ?? 0) || min > b.depth + (b.profile?.max ?? 0)) continue
      const end = Math.min(a.x + a.w, b.x + b.w)
      let rear = behind(a, b, b.x)
      for (let x = b.x + 1; x < end; x++) {
        const next = behind(a, b, x)
        if (rear === next) continue
        // Reinsert just one sprite at a crossing, leaving the wider one whole.
        const cut = a.w < b.w ? a : b
        if (!cuts.has(cut)) cuts.set(cut, new Set())
        cuts.get(cut)!.add(x)
        rear = next
      }
    }
  }
  const parts: Sprite[] = []
  for (const sprite of solid) {
    const edges = cuts.get(sprite)
    if (!edges) {
      parts.push(sprite)
      continue
    }
    let x = sprite.x
    for (const end of [...edges, x + sprite.w].sort((a, b) => a - b)) {
      const offset = x - sprite.x
      parts.push({ ...sprite, x, strip: offset, u: sprite.u + offset, w: end - x })
      x = end
    }
  }

  // Sweep left to right. Only strips touching this column constrain the
  // insertion point. Link each new strip after its nearest neighbor behind it.
  const next = new Map<Sprite | undefined, Sprite | undefined>()
  const active: Sprite[] = []
  for (const part of parts.sort((a, b) => a.x - b.x)) {
    let count = 0, index = 0
    for (const sprite of active) {
      if (sprite.x + sprite.w <= part.x) continue
      if (index === count && behind(sprite, part, part.x)) index++
      active[count++] = sprite
    }
    active.length = count
    const previous = active[index - 1]
    next.set(part, next.get(previous))
    next.set(previous, part)
    active.splice(index, 0, part)
  }
  const ordered = sprites.filter(s => s.depth === -Infinity)
  for (let part = next.get(undefined); part; part = next.get(part)) ordered.push(part)
  return ordered
}

export function settlementSprites(level: Settlement, state: Preview) {
  const sprites: Sprite[] = []
  function add(u: number, v: number, w: number, h: number, x: number, y: number, depth: number, profile?: Profile) {
    sprites.push({ u, v, w, h, x, y, depth, profile, order: sprites.length })
  }
  function shadow(x: number, y: number, { u, v, width, height, left, top }: Shadow) {
    add(u, v, width, height, x - left, y - top, -Infinity)
  }
  for (const block of level.props ?? []) {
    for (const prop of block.props) {
      const { x, y, u, v, feet } = propFrame(prop)
      add(u, v, propWidth, propHeight, x, y, feet, foundation(propProfile(level.race, prop)))
    }
  }
  const { buildings, towers } = level
  if (level.fort || level.cityWall) {
    createDefenses(level).draw(undefined, state, 0, true, shadow,
      (_, x, y, u, v, w, h, depth, slope) => add(u, v, w, h, x, y, depth ?? -Infinity, slope ? wall(slope) : undefined))
  }
  for (const [index, { x, y, maxHp }] of [...buildings, ...towers].entries()) {
    const { art: recipe } = siteSpec(level, index)
    const { art } = materialFor(siteMaterial(level, index))
    const hp = state === 'captured' ? 0 : state?.hp[index] ?? maxHp
    const at = row(y), base = y * projection, center = Math.round(x)
    const stage = damageStage(hp, maxHp)
    const { u, v, w, h, top } = hp ? standingFrame(recipe, art, stage) : collapseFrame(recipe, art, Infinity)
    if (hp) shadow(center, at, siteShadow(recipe, art))
    add(u, v, w, h, center - w / 2, at - top, hp ? base : -Infinity,
      hp ? foundation(buildingProfile(level.race, recipe, art)) : undefined)
    const sails = siteSails(recipe, level.race)
    if (sails && stage < 3) {
      const { u, v, size } = sails
      add(u, v, size, size, center + sails.dx - size / 2, at + sails.dy - size / 2, base, foundation(sailProfile(art)))
    }
  }
  return sprites.some(s => s.profile) ? depthStrips(sprites) : sprites.sort((a, b) => a.depth - b.depth)
}

export function settlementArt(level: Settlement, sheet: ImageBitmap, state: Preview) {
  const sprites = settlementSprites(level, state)
  const origin = row(level.y)
  const canvas = document.createElement('canvas')
  canvas.className = 'world-buildings'
  const ctx = canvas.getContext('2d')!
  const bounds = {
    left: Math.floor(Math.min(...sprites.map(s => s.x))), top: Math.floor(Math.min(...sprites.map(s => s.y))),
    right: Math.ceil(Math.max(...sprites.map(s => s.x + s.w))), bottom: Math.ceil(Math.max(...sprites.map(s => s.y + s.h))),
  }
  let controller: AbortController | undefined
  let detail: PreviewDetail | undefined
  let visible = sprites
  let terrain: TerrainDepth
  let scale = 0, left = 0, top = 0, width = 0, height = 0
  function paint() {
    ctx.clearRect(level.x + left, origin + top, width, height)
    for (const frame of visible) {
      const { u, v, w, h, x, y, depth, profile, strip } = frame
      const px = level.x + x, py = origin + y
      const clip = terrain(px, py, w, h, origin + depth, profile?.rows, strip)
      const crop = detail?.(frame)
      if (clip || strip !== undefined) ctx.save()
      if (clip) ctx.clip(clip, 'evenodd')
      if (strip !== undefined) {
        ctx.beginPath()
        ctx.rect(px, py, w, h)
        ctx.clip()
      }
      if (crop) ctx.drawImage(crop.image, px + crop.x - (strip ?? 0), py + crop.y,
        crop.image.width / closeScale, crop.image.height / closeScale)
      else ctx.drawImage(sheet, u, v, w, h, px, py, w, h)
      if (clip || strip !== undefined) ctx.restore()
    }
  }

  function draw(depth: TerrainDepth, close?: { view: View, density: number }) {
    const density = close?.density ?? 1
    const view = close?.view
    const x = view ? Math.max(bounds.left, -view.cx) : bounds.left
    const y = view ? Math.max(bounds.top, -view.cy) : bounds.top
    const w = Math.max(0, (view ? Math.min(bounds.right, view.w - view.cx) : bounds.right) - x)
    const h = Math.max(0, (view ? Math.min(bounds.bottom, view.h - view.cy) : bounds.bottom) - y)
    const changed = density !== scale || left !== x || top !== y || width !== w || height !== h
    if (!changed && terrain === depth) return
    terrain = depth
    if (!changed) return paint()
    controller?.abort()
    detail = undefined
    scale = density
    left = x
    top = y
    width = w
    height = h
    canvas.width = w * scale
    canvas.height = h * scale
    canvas.style.width = w + 'px'
    canvas.style.height = h + 'px'
    canvas.style.left = level.x + x + 'px'
    canvas.style.top = origin + y + 'px'
    ctx.imageSmoothingEnabled = false
    ctx.scale(scale, scale)
    ctx.translate(-level.x - x, -origin - y)
    visible = view ? sprites.filter(s => s.x < x + w && s.y < y + h && s.x + s.w > x && s.y + s.h > y) : sprites
    paint()
    if (!view || !visible.length) return
    controller = new AbortController()
    const { signal } = controller
    let scheduled = false
    function show(result: PreviewDetail) {
      detail = result
      if (scheduled) return
      scheduled = true
      requestAnimationFrame(() => {
        scheduled = false
        if (!signal.aborted) paint()
      })
    }
    void import('./preview-detail.ts').then(module => module.previewDetail(level.race, visible, signal, show)).catch(error => {
      if (!signal.aborted) {
        controller?.abort()
        console.warn('Cannot prepare settlement preview', { district: level.id, error })
      }
    })
  }
  function contains(x: number, y: number) {
    const rect = canvas.getBoundingClientRect()
    if (x < rect.left || y < rect.top || x >= rect.right || y >= rect.bottom) return false
    const u = Math.floor((x - rect.left) * canvas.width / rect.width)
    const v = Math.floor((y - rect.top) * canvas.height / rect.height)
    return ctx.getImageData(u, v, 1, 1).data[3] !== 0
  }
  return { layout: level, canvas, draw, contains, remove() { controller?.abort(); canvas.remove() } }
}
