import { inspectionFade, prepareZoom } from './atlas-tiles.ts'
import { closeUnit } from './close-units.ts'
import { unitCatalogs, unitFor, type UnitSlot } from '../content/units.ts'
import type { GameCommand, IdleTroop } from '../simulation/worker-protocol.ts'
import type { Kingdom } from '../generation/campaign.ts'
import { gridIndex, gridPoint, worldStep } from '../generation/world-grid.ts'
import type { AtlasView } from '../input/atlas.ts'
import { idlePace, idleRadius, idleWalk } from '../simulation/idle.ts'
import { createStroke } from '../simulation/stroke.ts'
import { eraserRadius, projection, stepMs, vanishTicks, type Brush, type Point, type Tool } from '../world.ts'
import type { TerrainDepth } from './atlas-depth.ts'
import { atlasWidth } from './sheet.ts'
import type { UnitSheet } from './sheets.ts'
import { direction, directions, tile, troopFrames } from './troop.ts'
import { starterFrames, unitAnimationFrame, unitParts } from './unit-sheet.ts'
import { shadowTransform, unitTransforms } from './unit-effects.ts'
import { squash, vanishFrames, vanishRow } from './vanish.ts'

type Stray = Point & {
  slot: UnitSlot, radius: number, born: number, erased?: number
  id: number, home: Point, neighbors: Set<Stray>, room: boolean, facing: number, phase: number
}

// Open country has no combat grid. Store only accepted placements in absolute world coordinates.
export function createStrays(surface: HTMLElement, terrain: { readonly depth: TerrainDepth }, report: (error: Error) => void, blocked: (point: Point) => boolean, send: (cmd: GameCommand) => void, summoned: (name: string) => void) {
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
  const troops: Stray[] = []
  let nextId = 0, lastWalk = 0
  let depth = terrain.depth
  const masks = new Map<Stray, Path2D | undefined>()
  let generation = 0
  let pending: (() => void)[] = []
  function summon(slot: UnitSlot, ticks: number) {
    return new Promise<boolean>(resolve => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = ({ data }) => {
        port1.close()
        resolve(data)
      }
      send({ type: 'summon', slot, ticks, reply: port2 })
    })
  }
  const stroke = createStroke(point => {
    if (tool === undefined || tool === 'eraser') return
    const slot = tool
    const { name, body: { radius }, spawnCooldownTicks } = unitFor(sheet.race, slot)
    const request = generation
    const probe = () => {
      if (blocked(point)) return
      void world!.openGround(point, radius).then(async open => {
        if (!open || generation !== request) return
        const overlaps = troops.filter(t => t.erased === undefined && (point.x - t.x) ** 2 + (point.y - t.y) ** 2 < (radius + t.radius) ** 2)
        if (overlaps.some(t => t.slot === slot)) return
        if (spawnCooldownTicks && (!await summon(slot, spawnCooldownTicks) || request !== generation)) return
        const born = performance.now()
        for (const troop of overlaps) troop.erased = born
        const before = troops.findIndex(t => t.y < point.y)
        const troop: Stray = { ...point, born, radius, slot, id: ++nextId, home: point, neighbors: new Set(),
          room: false, facing: 3, phase: -1 }
        // Only neighbors whose walking circles overlap can ever meet.
        for (const other of troops) {
          if (other.erased !== undefined || Math.hypot(point.x - other.home.x, point.y - other.home.y) >
            2 * idleRadius + radius + other.radius + 2) continue
          troop.neighbors.add(other)
          other.neighbors.add(troop)
        }
        troops.splice(before < 0 ? troops.length : before, 0, troop)
        summoned(name)
        void world!.openGround(point, radius + idleRadius + 1).then(room => { troop.room = room }).catch(report)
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

  let erasedByBrush = 0
  function erase(point: Point) {
    for (const troop of troops) {
      if (troop.erased !== undefined || Math.hypot(point.x - troop.x, point.y - troop.y) > eraserRadius) continue
      troop.erased = performance.now()
      erasedByBrush++
    }
  }

  function wander(time: number) {
    if (time - lastWalk < stepMs) return
    lastWalk = time
    let moved = false
    for (const troop of troops) {
      if (!troop.room || troop.erased !== undefined) continue
      const phase = troop.phase
      troop.phase = -1
      const goal = idleWalk(troop.home, troop.id, Math.floor((time - troop.born) / stepMs))
      const dx = goal.x - troop.x, dy = goal.y - troop.y
      const distance = Math.hypot(dx, dy)
      if (distance < 1) continue
      const x = troop.x + dx * idlePace / distance, y = troop.y + dy * idlePace / distance
      let blocked = false
      for (const other of troop.neighbors) {
        if (other.erased === undefined && (x - other.x) ** 2 + (y - other.y) ** 2 < (troop.radius + other.radius) ** 2) {
          blocked = true
          break
        }
      }
      if (blocked) continue
      troop.x = x
      troop.y = y
      troop.facing = direction(Math.atan2(dy, dx))
      troop.phase = (Math.max(0, phase) + idlePace) % 12
      masks.delete(troop)
      moved = true
    }
    if (moved) troops.sort((a, b) => b.y - a.y)
  }

  function detach(troop: Stray) {
    masks.delete(troop)
    for (const other of troop.neighbors) other.neighbors.delete(troop)
  }

  let joining = false
  function regroup(near: (center: Point, margin: number) => boolean) {
    if (joining || !playing || !troops.length) return
    const nearby = new Map<number, boolean>()
    const candidates: IdleTroop[] = []
    for (const { id, slot, x, y, erased } of troops) {
      if (erased !== undefined) continue
      const cell = gridIndex(x, y)
      if (!nearby.has(cell)) nearby.set(cell, near(gridPoint(cell), worldStep / 2))
      if (!nearby.get(cell)) continue
      candidates.push({ id, slot, x, y })
    }
    if (!candidates.length) return
    joining = true
    send({ type: 'join', troops: candidates })
  }

  function joined(ids: number[]) {
    joining = false
    if (!ids.length) return
    const accepted = new Set(ids)
    let kept = 0
    for (const troop of troops) {
      if (accepted.has(troop.id)) detach(troop)
      else troops[kept++] = troop
    }
    troops.length = kept
    if (!troops.length) ctx.clearRect(0, 0, canvas.width, canvas.height)
  }

  function draw(time: number, paused: boolean) {
    if (!troops.length) return
    if (playing && !paused) wander(time)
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
        detach(t)
        troops.splice(i, 1)
        continue
      }
      const x = Math.round(innerWidth / 2 + (t.x - view.x) * zoom)
      const y = Math.round(innerHeight / 2 + (t.y * projection - view.y) * zoom)
      const margin = 120 * Math.max(1, zoom)
      if (x < -margin || y < -margin || x > innerWidth + margin || y > innerHeight + margin) continue
      const { art, powers } = unitFor(sheet.race, t.slot)
      const d = t.facing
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
        const frame = unitAnimationFrame(art, { ...t, attackTick: -1, runPhase: t.phase, idleTicks: age }, powers[0], age)
        const parts = unitParts(art, d, frame)
        const [wide, rise, slant, opacity] = unitTransforms[shadowTransform]
        ctx.save()
        ctx.transform(wide * sx, 0, slant * sy, rise * sy, x, y)
        ctx.globalAlpha = opacity
        ctx.filter = 'brightness(0)'
        for (const part of parts) {
          if (part) ctx.drawImage(sheet.bitmap, part.u - (starter ? starter.u : 0), part.v - (starter ? starter.v : 0),
            part.width, part.height, -part.left, -part.feet, part.width, part.height)
        }
        ctx.restore()
        const page = zoom > prepareZoom ? closeUnit(sheet.race, art, time) : undefined
        const fade = page?.ready ? Math.max(0, Math.min(1, (time - page.ready) / 160, inspectionFade(zoom))) : 0
        for (const part of parts) {
          if (!part) continue
          const left = x - part.left * sx, top = y - part.feet * sy - lift * zoom
          if (fade < 1) {
            ctx.globalAlpha = 1 - fade * fade
            ctx.drawImage(sheet.bitmap, part.u - (starter ? starter.u : 0), part.v - (starter ? starter.v : 0),
              part.width, part.height, left, top, part.width * sx, part.height * sy)
          }
          if (page?.image && fade) {
            const w = page.image.width / directions, h = page.image.height / troopFrames
            ctx.globalAlpha = fade
            ctx.drawImage(page.image, d * w, frame * h, w, h, left, top, part.width * sx, part.height * sy)
          }
          ctx.globalAlpha = 1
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
      erasedByBrush = 0
      tool = selected
      stroke.setEraser(tool === 'eraser' ? erase : undefined)
      stroke.sample(point)
      return erasedByBrush
    },
    stop: stroke.stop, draw, regroup, joined,
  }
}
