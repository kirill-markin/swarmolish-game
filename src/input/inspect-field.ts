import type { UnitSlot } from '../content/units.ts'
import type { Point } from '../world.ts'
import { visible, type Body, type PresentedBody, type Building } from '../rendering/inspection-sprites.ts'
import { backgroundDepth, type DistrictFrame } from '../rendering/frame.ts'
import type { createScene } from '../rendering/scene.ts'
import { ridgeX } from '../rendering/landscape-layout.ts'
import { sceneryScale } from '../rendering/prop-layout.ts'
import { landscapeY } from '../rendering/sheet.ts'
import { unitPageWidth } from '../rendering/unit-sheet.ts'

export type FieldSubject =
  | { kind: 'troop', id: number }
  | { kind: 'defender', index: number, spawnedAt?: number }
  | { kind: 'site', index: number }
  | { kind: 'defense', index: number }
  | { kind: 'tool', tool: UnitSlot }

let pixelReader: OffscreenCanvasRenderingContext2D | undefined
function reader() {
  pixelReader ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
  pixelReader.imageSmoothingEnabled = false
  pixelReader.clearRect(0, 0, 1, 1)
  return pixelReader
}

// Sample the same crop and registration that will be displayed. Unlike a
// handbook subject, this distinguishes two open-country troops of one type.
export function inspectBody(bodies: readonly PresentedBody[], point: Point, zoom: number, eligible?: (body: Body) => boolean) {
  const sample = { x: point.x - .5 / zoom, y: point.y - .5 / zoom, zoom }
  for (let i = bodies.length - 1; i >= 0; i--) {
    const { body, paint } = bodies[i]
    if (eligible && !eligible(body)) continue
    if (!visible(body.sprite, sample, 1, 1)) continue
    const pixel = reader()
    paint(pixel, sample)
    if (pixel.getImageData(0, 0, 1, 1).data[3]) return body
  }
}

export function covered(buildings: readonly Building[], point: Point) {
  const pixel = reader()
  for (const b of buildings) {
    const x = Math.floor((point.x - b.x) * b.scale), y = Math.floor((point.y - b.y) * b.scale)
    if (x < 0 || y < 0 || x >= b.width || y >= b.height) continue
    pixel.drawImage(b.image, b.u + x, b.v + y, 1, 1, 0, 0, 1, 1)
  }
  return !!pixel.getImageData(0, 0, 1, 1).data[3]
}

type Scene = Pick<ReturnType<typeof createScene>, 'pick'>
export function inspectLayers(x: number, y: number, scene: Scene): { subject: FieldSubject, id?: number } | undefined {
  const view = scene.pick()
  if (!view) return
  const { frame, density, depthMargin, height, units } = view
  const { layers, starts, owners, order, count, actors, upload } = frame
  x = (Math.floor(x * density) + .5) / density
  y = (Math.floor(y * density) + .5) / density

  function covers(buffer: Float32Array, offset: number, layer?: DistrictFrame): boolean {
    const dx = x - buffer[offset], dy = y - buffer[offset + 1]
    if (dx < 0 || dy < 0 || dx >= buffer[offset + 4] || dy >= buffer[offset + 5]) return false
    if (!layer) return true
    const source = buffer[offset + 2], row = buffer[offset + 3]
    const scale = sceneryScale(source, row)
    let u = source + Math.floor(dx * scale), v = row + Math.floor(dy * scale)
    const page = Math.floor(u / unitPageWidth)
    const { sheet, mountains } = layer
    let image = page ? units[page - 1]! : sheet
    u -= page * unitPageWidth
    if (!page && mountains && u >= ridgeX && u < ridgeX + mountains.width
      && v >= landscapeY && v < landscapeY + mountains.height) {
      image = mountains
      u -= ridgeX
      v -= landscapeY
    }
    const pixel = reader()
    pixel.drawImage(image, u, v, 1, 1, 0, 0, 1, 1)
    return pixel.getImageData(0, 0, 1, 1).data[3] !== 0
  }

  // Covered troops remain selectable through their tint. Read the actual upload front to back.
  for (let i = count - 1; i >= 0; i--) {
    const index = order[i], owner = owners[index], layer = layers[owner]
    const local = index - starts[owner], target = layer.targets[local]
    if (!target || !covers(upload, actors + i * 8, layer)) continue
    if (local >= layer.countryStart) return { subject: { kind: 'tool', tool: (target - 1) as UnitSlot } }
    const guard = -target - 1
    const subject: FieldSubject = target > 0 ? { kind: 'troop', id: target }
      : { kind: 'defender', index: guard, spawnedAt: layer.guards[guard].spawnedAt }
    return { subject, id: layer.id }
  }

  let nearest = -Infinity, terrain = -Infinity
  let hit: { subject: FieldSubject, id?: number } | undefined
  const depth = (value: number) => Math.max(-depthMargin, Math.min(height + depthMargin, value))
  for (let n = layers.length - 1; n >= 0; n--) {
    const layer = layers[n]
    const { instances, terrainStart, sceneryStart, siteStart, overlayStart, siteTargets } = layer
    for (let i = overlayStart - 8; i >= sceneryStart; i -= 8) {
      const feet = instances[i + 6]
      if (feet === backgroundDepth) continue
      const style = instances[i + 7]
      const slope = 2 * (style - Math.round(style))
      const row = depth(feet + slope * (x - instances[i] - instances[i + 4] / 2))
      if (row <= nearest || !covers(instances, i, layer)) continue
      nearest = row
      const target = siteTargets[(i - siteStart) / 8]
      hit = i < siteStart ? undefined : { id: layer.id, subject: target < 0
        ? { kind: 'defense', index: -1 - target } : { kind: 'site', index: target } }
    }
    for (let i = terrainStart; i < sceneryStart; i += 8) {
      const row = depth(instances[i + 6])
      if (row > terrain && covers(instances, i)) terrain = row
    }
  }
  return terrain > nearest ? undefined : hit
}
