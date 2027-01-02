import { overlapsWater, type Moat } from '../fort.ts'
import { impactAt, type Footprint } from '../generation/impact-terrain.ts'
import { projection } from '../world-core.ts'
import { mix } from '../random.ts'
import { worldTileApron as pad } from './atlas-tiles.ts'
import { surface } from './surface.ts'
import type { paintInspection } from './inspection.ts'
import type { Tree } from './world-understory.ts'

type Light = 'wave' | 'foam' | 'coal' | 'spark' | 'dust' | 'bubble' | 'snow'
type Pose = { width: number, height: number, changes: Uint32Array }
export type Accent = { x: number, y: number, hash: number } & (
  | { kind: Light }
  | { kind: 'glint', color: string }
  | { kind: 'crown' | 'grass', pose: Pose }
)
export type Channel = { moat: Moat, x: number, y: number, material: number }
export type Tuft = { x: number, y: number, radius: number, height: number, hash: number, ear?: Int8Array }

function phase(x: number, y: number) {
  return mix(Math.imul(4 * x, 73856093) ^ Math.imul(4 * y, 19349663))
}

// Transfer only changed pixels in the second pose. A root owns the timing
// across tile seams. Clip the change to the tile core and the visible plant.
function bend(pixels: Uint32Array, ground: Uint32Array, size: number, scenery: Terrain['scenery'],
  { x, y, radius, height, hash, ear }: Tuft, root?: number, owner?: number): Accent | undefined {
  const depth = scenery?.depth, owners = scenery?.owners
  const west = Math.max(pad, x - radius), east = Math.min(size - pad, x + radius)
  const north = Math.max(pad, y - height), south = Math.min(size - pad, y - height * .28)
  const direction = hash & 1 ? 1 : -1
  const reach = height > 80 ? 4 : height > 10 ? 3 : 2
  let l = east, r = west, t = size, b = 0
  const changes: number[] = []
  for (let j = north; j < south; j++) {
    const shift = direction * Math.round(reach * (y - j) / height)
    // Only the ear bends above a furrow. Its row spans come from the crop painter.
    const row = 2 * (y - j)
    if (ear && !ear[row + 1] && !ear[row]) continue
    const start = ear ? Math.max(west, x + ear[row] + Math.min(0, shift)) : west
    const end = ear ? Math.min(east, x + ear[row + 1] + Math.max(0, shift)) : east
    for (let i = start; i < end; i++) {
      const k = j * size + i, from = k - shift
      if (pixels[k] === pixels[from]) continue
      if (root !== undefined && depth) {
        if (depth[k] > root || depth[from] > root) continue
        if (owners && owner !== undefined) {
          if (owners[k] !== owner && owners[from] !== owner || owners[k] > owner || owners[from] > owner) continue
        } else if (depth[k] !== root && depth[from] !== root) continue
      } else {
        if (depth && (depth[k] !== -Infinity || depth[from] !== -Infinity)) continue
        if (pixels[k] === ground[k] && pixels[from] === ground[from]) continue
      }
      changes.push(k, pixels[from])
      l = Math.min(l, i)
      r = Math.max(r, i)
      t = Math.min(t, j)
      b = j
    }
  }
  if (!changes.length) return
  // Composited canvas origins snap before camera magnification.
  l -= l % 4
  t -= t % 4
  const width = r - l + 1
  for (let i = 0; i < changes.length; i += 2) {
    const k = changes[i]
    changes[i] = (Math.floor(k / size) - t) * width + k % size - l
  }
  const pose = { width, height: b - t + 1, changes: new Uint32Array(changes) }
  return { kind: root === undefined ? 'grass' : 'crown', x: l, y: t, hash, pose }
}

type Terrain = {
  ground: Uint32Array, kinds: Uint8Array, road: Uint8Array, stride: number, trees: Tree[], tufts: Tuft[],
  scenery: ReturnType<typeof paintInspection>, channels: Channel[],
}

// Moats and permanent impacts replace the base surface. Use the same geometry
// as movement and sample only the sparse animation anchors, even in a large lake.
export function ambientPatches(final: ImageData, left: number, top: number, areas: readonly Footprint[],
  terrain?: Terrain) {
  const size = final.width, side = (size - 2 * pad) / 4
  const pixels = new Uint32Array(final.data.buffer)
  const result: Accent[] = []
  if (terrain) {
    const { trees, tufts, scenery, ground } = terrain
    if (scenery) for (const [index, tree] of trees.entries()) {
      if (tree.species === 'sculpture' || tree.species === 'basalt') continue
      const pose = bend(pixels, ground, size, scenery, {
        x: Math.round((tree.x - left) * 4), y: Math.round((tree.y - top) * 4),
        height: tree.top * 4, radius: tree.width * 2, hash: phase(tree.x, tree.y),
      }, Math.fround(tree.y), index + 1)
      if (pose) result.push(pose)
    }
    for (const tuft of tufts) {
      if (areas.length && impactAt(areas, left + tuft.x / 4, (top + tuft.y / 4) / projection, 4)) continue
      if (terrain.channels.some(c => overlapsWater(c.moat, tuft.x / 4 - c.x, (tuft.y / 4 - c.y) / projection, 4))) continue
      const pose = bend(pixels, ground, size, scenery, tuft)
      if (pose) result.push(pose)
    }
  }

  const west = left + pad / 4, north = top + pad / 4
  for (let row = Math.floor(north / 8); row * 8 < north + side; row++) {
    for (let col = Math.floor(west / 12); col * 12 < west + side; col++) {
      const hash = phase(col, row)
      const a = col * 12 + hash % 12 - west, b = row * 8 + (hash >>> 8) % 8 - north
      if (a < 0 || a >= side || b < 0 || b >= side) continue
      const x = pad + a * 4, y = pad + b * 4, at = y * size + x
      const depth = terrain?.scenery?.depth
      if (depth && depth[at] !== -Infinity) {
        if (hash % 7 === 0 && !terrain.trees.some(tree => Math.fround(tree.y) === depth[at]))
          result.push({ x, y, hash, kind: 'dust' })
        continue
      }
      const impact = areas.length ? impactAt(areas, west + a, (north + b) / projection, 0) : undefined
      const channel = terrain?.channels.find(c => overlapsWater(c.moat, x / 4 - c.x, (y / 4 - c.y) / projection, 0))
      let material: number
      if (impact) material = impact.spell === 'moonfall' ? surface.water : surface.loam
      else if (channel) material = channel.material
      else {
        if (!terrain) continue
        const k = (b + pad) * terrain.stride + a + pad
        if (terrain.road[k] || pixels[at] !== terrain.ground[at]) continue
        material = terrain.kinds[k]
      }
      const red = final.data[4 * at], green = final.data[4 * at + 1], blue = final.data[4 * at + 2]
      let kind: Light
      if (material === surface.water) {
        kind = green > 198 && blue < 230 ? 'foam' : 'wave'
        // A moving crest needs clear water along its whole path.
        let clear = true
        for (let i = at - 8; i <= at + 26; i++) {
          if ((!impact && !channel && terrain && pixels[i] !== terrain.ground[i]) ||
            final.data[4 * i] > final.data[4 * i + 2] + 28 || depth && depth[i] !== -Infinity) {
            clear = false
            break
          }
        }
        if (!clear) continue
      } else if (material === surface.lava || material === surface.ash || material === surface.basalt) {
        if (red > 180 && blue < 100) kind = hash % 4 ? 'coal' : 'spark'
        else if (!channel && hash % 5 === 0) kind = 'spark'
        else continue
      } else {
        if (hash % 4) continue
        if (material === surface.snow) kind = 'snow'
        else if (material === surface.marsh) kind = 'bubble'
        else if (material === surface.forest || material === surface.meadow) continue
        else kind = 'dust'
      }
      result.push({ x, y, hash, kind })
    }
  }
  return result
}
