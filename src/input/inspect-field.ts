import { ground } from '../content/ground.ts'
import type { WorldSubject } from '../handbook-world.ts'
import type { UnitSlot } from '../content/units.ts'
import { backgroundDepth, type DistrictFrame } from '../rendering/frame.ts'
import type { createScene } from '../rendering/scene.ts'
import { contactOffset } from '../rendering/contact-profile.ts'
import { profilePoints } from '../rendering/foundations.ts'
import { wallDepthLimit } from '../rendering/rampart.ts'
import { propFrame, propKinds } from '../rendering/prop-layout.ts'
import { ridgeX, sculptureTile, treeTile, treeWidth, ridgeHeight } from '../rendering/landscape-layout.ts'
import { landscapeY } from '../rendering/sheet.ts'
import { teamCount, unitTransforms } from '../rendering/unit-effects.ts'
import { unitPageWidth } from '../rendering/unit-sheet.ts'

export type FieldSubject =
  | { kind: 'troop', id: number }
  | { kind: 'defender', index: number, spawnedAt?: number }
  | { kind: 'site', index: number }
  | { kind: 'defense', index: number }
  | { kind: 'tool', tool: UnitSlot }

let pixelReader: OffscreenCanvasRenderingContext2D | undefined
export type Scene = Pick<ReturnType<typeof createScene>, 'pick'>
type Hit = { subject: FieldSubject | WorldSubject, id?: number }

const props = new Map(propKinds.map(kind => [propFrame({ kind, x: 0, y: 0 }).u, kind]))

function scenery(layer: DistrictFrame, offset: number): WorldSubject {
  const { instances, race } = layer
  const u = instances[offset + 2], v = instances[offset + 3] - landscapeY
  const prop = v < 0 && props.get(u)
  if (prop) return { kind: 'scenery', race, prop, u, v: instances[offset + 3] }
  if (v < ridgeHeight && u >= ridgeX) return { kind: 'ground', ground: ground.mountain }
  if (v < ridgeHeight && u >= treeWidth) {
    return { kind: 'scenery', race, prop: 'sculpture', variant: (u - treeWidth) / sculptureTile.width }
  }
  return { kind: 'ground', ground: v === treeTile.height ? ground.needle : ground.tree,
    pine: false, variant: u / treeTile.width }
}

export function inspectLayers(x: number, y: number, scene: Scene): Hit | undefined {
  const view = scene.pick()
  if (!view) return
  const { frame, density, depthMargin, height, units } = view
  const { layers, starts, owners, order, count, actors, upload } = frame
  x = (Math.floor(x * density) + .5) / density
  y = (Math.floor(y * density) + .5) / density

  function covers(buffer: Float32Array, offset: number, layer?: DistrictFrame): boolean {
    let dx = x - buffer[offset], dy = y - buffer[offset + 1]
    const style = buffer[offset + 7]
    if (style >= teamCount) {
      const [width, height] = unitTransforms[Math.floor((style + 1) / teamCount)]
      dx /= width
      dy /= height
    }
    if (dx < 0 || dy < 0 || dx >= buffer[offset + 4] || dy >= buffer[offset + 5]) return false
    if (!layer) return true
    const source = buffer[offset + 2], row = buffer[offset + 3]
    let u = source + Math.floor(dx), v = row + Math.floor(dy)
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
    pixelReader ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
    pixelReader.clearRect(0, 0, 1, 1)
    pixelReader.drawImage(image, u, v, 1, 1, 0, 0, 1, 1)
    return pixelReader.getImageData(0, 0, 1, 1).data[3] !== 0
  }

  // Covered troops remain selectable through their tint. Read the actual upload front to back.
  for (let i = count - 1; i >= 0; i--) {
    const index = order[i], owner = owners[index], layer = layers[owner]
    const local = index - starts[owner], target = layer.targets[local]
    if (!target || !covers(upload, actors + i * 8, layer)) continue
    // Country troops use slot + 1. Residents follow them in the same pass.
    if (local >= layer.countryStart) return target < 0 ? { subject: { kind: 'resident', race: layer.race } }
      : { subject: { kind: 'tool', tool: (target - 1) as UnitSlot } }
    const guard = -target - 1
    // Sentry targets continue after the guards and identify their wall section.
    if (guard >= layer.guards.length) return { id: layer.id, subject: { kind: 'defense', index: guard - layer.guards.length } }
    const subject: FieldSubject = target > 0 ? { kind: 'troop', id: target }
      : { kind: 'defender', index: guard, spawnedAt: layer.guards[guard].spawnedAt }
    return { subject, id: layer.id }
  }

  let nearest = -Infinity, terrain = -Infinity
  let hit: Hit | undefined
  const depth = (value: number) => Math.max(-depthMargin, Math.min(height + depthMargin, value))
  for (let n = layers.length - 1; n >= 0; n--) {
    const layer = layers[n]
    const { instances, terrainStart, sceneryStart, siteStart, overlayStart, siteTargets } = layer
    for (let i = overlayStart - 8; i >= sceneryStart; i -= 8) {
      const feet = instances[i + 6]
      if (feet === backgroundDepth) continue
      const style = instances[i + 7]
      const slope = 2 * (style - Math.round(style))
      const dx = x - instances[i] - instances[i + 4] / 2
      const offset = style < -1 ? contactOffset(profilePoints(-2 - Math.trunc(style)), x - instances[i])
        : slope * Math.max(-wallDepthLimit, Math.min(wallDepthLimit, dx))
      const row = depth(feet + offset)
      if (row <= nearest || !covers(instances, i, layer)) continue
      nearest = row
      if (i < siteStart) {
        hit = { subject: scenery(layer, i) }
        continue
      }
      const target = siteTargets[(i - siteStart) / 8]
      hit = { id: layer.id, subject: target < 0
        ? { kind: 'defense', index: -1 - target } : { kind: 'site', index: target } }
    }
    for (let i = terrainStart; i < sceneryStart; i += 8) {
      const row = depth(instances[i + 6])
      if (row > terrain && covers(instances, i)) terrain = row
    }
  }
  const { terrainInstances } = view
  if (terrainInstances && hit) {
    for (let i = 0; i < terrainInstances.length; i += 8) {
      if (depth(terrainInstances[i + 6]) > nearest && covers(terrainInstances, i)) return
    }
  }
  return terrain > nearest ? undefined : hit
}
