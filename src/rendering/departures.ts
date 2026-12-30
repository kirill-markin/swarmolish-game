import { unitCatalogs, unitFor, type UnitSlot } from '../content/units.ts'
import type { AtlasView } from '../input/atlas.ts'
import type { DepartureGroup } from '../simulation/worker-client.ts'
import { projection, type Point } from '../world.ts'
import { atlasWidth } from './sheet.ts'
import type { UnitSheet } from './sheets.ts'
import { direction, directions, tile } from './troop.ts'
import { eraseTransform, unitTransforms } from './unit-effects.ts'
import { starterFrames, unitFrame } from './unit-sheet.ts'
import { squash, vanishFrames, vanishRow } from './vanish.ts'

type Departure = Point & { slot: UnitSlot, facing: number, elevation?: number }

export function playDepartures(surface: HTMLElement, camera: () => AtlasView, groups: DepartureGroup[],
  site: Point, strays: readonly Departure[], { race, bitmap, starter }: UnitSheet, scenery: ImageBitmap) {
  const troops = [...strays]
  for (const { origin, troops: removed } of groups) {
    const center = origin ?? site
    for (const { x, y, kind, facing, elevation } of removed) {
      troops.push({ x: center.x + x, y: center.y + y, slot: kind, facing: direction(facing), elevation })
    }
  }
  if (!troops.length) return
  troops.sort((a, b) => a.y - b.y)
  const offset = starter ? starterFrames(unitCatalogs[race]).body : undefined
  const canvas = document.createElement('canvas')
  canvas.className = 'departures'
  const ctx = canvas.getContext('2d')!
  surface.append(canvas)
  const start = performance.now()
  let lastFrame = -1
  let lastView: AtlasView | undefined

  function draw(time: number) {
    const frame = Math.floor(Math.max(0, time - start) * vanishFrames / 900)
    if (frame >= vanishFrames) return canvas.remove()
    requestAnimationFrame(draw)
    const view = camera()
    if (frame === lastFrame && view.x === lastView?.x && view.y === lastView.y && view.zoom === lastView.zoom
      && canvas.width === innerWidth && canvas.height === innerHeight) return
    lastFrame = frame
    lastView = { ...view }
    if (canvas.width !== innerWidth) canvas.width = innerWidth
    if (canvas.height !== innerHeight) canvas.height = innerHeight
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = false
    // Keep the burst legible even when a single gesture crosses the entire map.
    const scale = Math.max(.625, view.zoom)
    const size = tile * Math.max(1, view.zoom)
    for (const troop of troops) {
      const x = Math.round(canvas.width / 2 + (troop.x - view.x) * view.zoom)
      const y = Math.round(canvas.height / 2 + (troop.y * projection - view.y - (troop.elevation ?? 0)) * view.zoom)
      if (x < -size * 2 || x > canvas.width + size * 2 || y < -size || y > canvas.height + size * 3) continue
      const d = troop.facing
      if (frame < squash.length) {
        const pose = unitFrame(unitFor(race, troop.slot).art, d, 0)
        const [w, h, , opacity] = unitTransforms[eraseTransform(frame)]
        ctx.globalAlpha = opacity
        ctx.drawImage(bitmap, pose.u - (offset?.u ?? 0), pose.v - (offset?.v ?? 0), pose.width, pose.height,
          x - pose.left * w * scale, y - (pose.feet * h + squash[frame][2]) * scale, pose.width * w * scale, pose.height * h * scale)
        ctx.globalAlpha = 1
      }
      ctx.drawImage(scenery, atlasWidth - (directions - d) * tile, vanishRow(frame), tile, tile,
        x - size / 2, y - 23 * size / tile, size, size)
    }
  }
  draw(start)
}
