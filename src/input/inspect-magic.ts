import type { Spell } from '../content/spells.ts'
import { preferences } from '../preferences.ts'
import { drawMapMagic } from '../rendering/magic.ts'
import { sigilSize, sigilX } from '../rendering/magic-tiles.ts'
import { iceBlocks } from '../spell-path.ts'
import { projection, type MagicEffect, type Point } from '../world.ts'
import { atDrawingScale, type AtlasView } from './atlas.ts'

export function inspectMagic(point: Point, fields: readonly MagicEffect[] | undefined, clock: number,
  view: AtlasView, width: number, height: number, reduced: boolean): Spell | undefined {
  if (!fields?.length) return
  const { zoom } = view
  const w = width / zoom, h = height / zoom
  const cx = w / 2 - view.x, cy = h / 2 - view.y
  const x = point.x + cx, y = point.y * projection + cy
  const overview = !atDrawingScale(zoom)
  const labels: number[] = []
  for (let i = fields.length - 1; i >= 0; i--) {
    const field = fields[i]
    if (field.silent || clock >= field.until) continue
    // The overview adds a fixed-size emblem above small spell footprints.
    if (overview && field.radius * zoom < 18) {
      const lift = (field.y - point.y) * projection * zoom
      if (Math.abs(point.x - field.x) * zoom <= 11 && lift >= 0 && lift <= 26) return field.kind
    }
    if (field.kind === 'iceWall' && field.end && iceBlocks(field, point, 0)) return field.kind

    // Replay the visible poses only on inspection. A cast can be airborne, expanding or moving.
    labels.length = 0
    drawMapMagic({ w, h, cx, cy, zoom }, [field], clock, reduced, preferences.effects, labels, { x: w, y: 0 })
    for (let j = 0; j < labels.length; j += 8) {
      if (labels[j + 2] === sigilX.star) continue
      const dx = (x - labels[j]) / labels[j + 4] - .5
      const dy = (y - labels[j + 1]) / labels[j + 5] - .5
      if (dx * dx + dy * dy <= (22 / sigilSize) ** 2) return field.kind
    }
  }
}
