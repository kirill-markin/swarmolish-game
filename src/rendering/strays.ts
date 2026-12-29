import { unitCatalogs, unitFor, type UnitSlot } from '../content/units.ts'
import type { Kingdom } from '../generation/campaign.ts'
import type { AtlasView } from '../input/atlas.ts'
import { createStroke } from '../simulation/stroke.ts'
import { eraserRadius, projection, stepMs, vanishTicks, type Brush, type Point, type Tool } from '../world.ts'
import type { TerrainDepth } from './atlas-depth.ts'
import { atlasWidth } from './sheet.ts'
import type { UnitSheet } from './sheets.ts'
import { directions, tile } from './troop.ts'
import { starterFrames, unitAnimationFrame, unitParts } from './unit-sheet.ts'
import { squash, vanishFrames, vanishRow } from './vanish.ts'

type Stray = Point & { slot: UnitSlot, radius: number, born: number, erased?: number }

// Open country has no combat grid. Store only accepted placements in absolute world coordinates.
export function createStrays(surface: HTMLElement, terrain: { readonly depth: TerrainDepth }, report: (error: Error) => void) {
  const canvas = document.createElement('canvas')
  canvas.id = 'strays'
  surface.append(canvas)
  const ctx = canvas.getContext('2d')!
  let world: Kingdom | undefined
  let view: AtlasView
  let playing = true
  let sheet: UnitSheet
  let scenery: ImageBitmap
  let tool: Tool | undefined
  let troops: Stray[] = []
  let depth = terrain.depth
  const masks = new Map<Stray, Path2D | undefined>()
  let generation = 0
  let pending: (() => void)[] = []
  const cooldowns = new Map<UnitSlot, number>()
  const stroke = createStroke(point => {
    if (tool === undefined || tool === 'eraser') return
    const slot = tool
    const { body: { radius }, spawnCooldownTicks } = unitFor(sheet.race, slot)
    const request = generation
    const probe = () => {
      void world!.openGround(point, radius).then(open => {
        if (!open || generation !== request) return
        const born = performance.now()
        if (born < (cooldowns.get(slot) ?? 0)) return
        const overlaps = troops.filter(t => t.erased === undefined && (point.x - t.x) ** 2 + (point.y - t.y) ** 2 < (radius + t.radius) ** 2)
        if (overlaps.some(t => t.slot === slot)) return
        for (const troop of overlaps) troop.erased = born
        const before = troops.findIndex(t => t.y < point.y)
        troops.splice(before < 0 ? troops.length : before, 0, { ...point, born, radius, slot })
        if (spawnCooldownTicks) cooldowns.set(slot, born + spawnCooldownTicks * stepMs)
      }).catch(report)
    }
    if (world) probe()
    else pending.push(probe)
  })
  function cancelSpawns() {
    generation++
    pending = []
    stroke.stop()
  }

  let erasedByBrush = false
  function erase(point: Point) {
    for (const troop of troops) {
      if (troop.erased !== undefined || Math.hypot(point.x - troop.x, point.y - troop.y) > eraserRadius) continue
      troop.erased = performance.now()
      erasedByBrush = true
    }
  }

  function draw(time: number) {
    if (!troops.length) return
    if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
      canvas.width = innerWidth
      canvas.height = innerHeight
      ctx.imageSmoothingEnabled = false
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const { zoom } = view
    if (depth !== terrain.depth) {
      depth = terrain.depth
      masks.clear()
    }
    const starter = sheet.starter && starterFrames(unitCatalogs[sheet.race]).body
    for (let i = troops.length - 1; i >= 0; i--) {
      const t = troops[i]
      const age = Math.floor((time - t.born) / stepMs)
      const phase = t.erased === undefined ? -1 : Math.max(0, Math.floor((time - t.erased) / stepMs * vanishFrames / vanishTicks))
      if (phase >= vanishFrames) {
        masks.delete(t)
        troops.splice(i, 1)
        continue
      }
      const x = Math.round(innerWidth / 2 + (t.x - view.x) * zoom)
      const y = Math.round(innerHeight / 2 + (t.y * projection - view.y) * zoom)
      if (x < -120 || y < -120 || x > innerWidth + 120 || y > innerHeight + 120) continue
      const { art, powers } = unitFor(sheet.race, t.slot)
      const d = 3
      if (!masks.has(t)) {
        const feet = Math.round(t.y * projection)
        const [body] = unitParts(art, d, 0)
        const half = Math.ceil(body.width * 36 / 64)
        masks.set(t, depth(Math.round(t.x) - half, feet - body.height, 2 * half, body.height + 24, feet))
      }
      const clip = masks.get(t)
      if (clip) {
        ctx.save()
        ctx.setTransform(zoom, 0, 0, zoom, innerWidth / 2 - view.x * zoom, innerHeight / 2 - view.y * zoom)
        ctx.clip(clip, 'evenodd')
        ctx.resetTransform()
      }
      if (phase < squash.length) {
        const [w, h, lift] = phase < 0 ? [32, 32, 0] : squash[phase]
        const sx = w * zoom / 32, sy = h * zoom / 32
        const frame = unitAnimationFrame(art, { ...t, attackTick: -1, runPhase: -1, idleTicks: age }, powers[0], age)
        ctx.fillStyle = '#21142d55'
        ctx.fillRect(x - 6 * sx, y - sy, 12 * sx, 3 * sy)
        for (const part of unitParts(art, d, frame)) {
          if (!part) continue
          ctx.drawImage(sheet.bitmap, part.u - (starter ? starter.u : 0), part.v - (starter ? starter.v : 0),
            part.width, part.height, x - part.left * sx, y - part.feet * sy - lift * zoom, part.width * sx, part.height * sy)
        }
      }
      if (phase >= 0) ctx.drawImage(scenery, atlasWidth - (directions - d) * tile, vanishRow(phase), tile, tile,
        x - 16 * zoom, y - 23 * zoom, tile * zoom, tile * zoom)
      if (clip) ctx.restore()
    }
  }

  return {
    connect(kingdom: Kingdom) {
      world = kingdom
      for (const probe of pending) probe()
      pending = []
    },
    equip(units: UnitSheet, sprites: ImageBitmap) {
      if (sheet && sheet.race !== units.race) {
        generation++
        masks.clear()
        for (const troop of troops) {
          if (troop.slot === unitCatalogs[sheet.race].opening.starter) troop.slot = unitCatalogs[units.race].opening.starter
          troop.radius = unitFor(units.race, troop.slot).body.radius
        }
      }
      sheet = units
      scenery = sprites
    },
    move(next: AtlasView, active: boolean) {
      view = next
      if (playing && !active) {
        cancelSpawns()
        for (const troop of troops) troop.erased ??= performance.now()
      }
      playing = active
    },
    get troops(): readonly Stray[] { return troops },
    sample(point: Brush, selected: Tool | undefined) {
      erasedByBrush = false
      tool = selected
      stroke.setEraser(tool === 'eraser' ? erase : undefined)
      stroke.sample(point)
      return erasedByBrush
    },
    stop: stroke.stop, cancelSpawns, draw,
  }
}
