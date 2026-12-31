import { squareKind } from '../generation/settlement-squares.ts'
import { mix } from '../generation/campaign-base.ts'
import type { RoadPiece, WorldSurface } from '../generation/world-network.ts'
import { roadSamples, segmentDepth, segmentIndex, type Segment } from '../generation/world-grid.ts'
import { clipSettlementRoads, inRoadBounds, openingRoads, outsideRoadBounds, type RoadBounds } from '../generation/settlement-roads.ts'
import type { StreetNetwork, WorldBattle } from '../generation/world-settlements.ts'
import { projection, type Point } from '../world.ts'
import { bridgeRuns } from './world-bridges.ts'
import { distanceToSegmentSquared, pathWidth, type Street } from '../terrain.ts'
import { random } from './pixels.ts'
import { tone, type Grain } from './contour.ts'

const surfaces = {
  trail: { width: .5, variation: .30, wear: 1.8, colors: [0x827444, 0x9c884d, 0xad9256, 0xbba164, 0xcdb179] },
  dirt: { width: .76, variation: .20, wear: 2.4, colors: [0x795438, 0x996c43, 0xaf8050, 0xc59860, 0xd6ac75] },
  gravel: { width: .92, variation: .12, wear: 1.9, colors: [0x806349, 0x997d5c, 0xb59974, 0xc7ac86, 0xe0c69e] },
  paving: { width: 1, variation: .05, wear: 1.4, colors: [0x766658, 0x8e7c6a, 0xa59580, 0xb8a791, 0xd2c0a3] },
}

type PaintedRoad = RoadPiece & { street?: true }

function streetPieces(world: WorldSurface, origin: Point, edge: number, streets: readonly Street[]): PaintedRoad[] {
  const phase = new Map<string, { offset: number, entering: boolean }>()
  const key = ({ x, y }: Point) => x + ',' + y
  const toWorld = ({ x, y }: Point) => ({ x: origin.x + x, y: origin.y + y })
  const pieces = streets.map(({ a, b, radius, surface }) => ({
    a: toWorld(a), b: toWorld(b), radius, surface, bridge: false, street: true as const,
  }))
  // The cut may be outside the tile. Read its original route even for a crop
  // showing just the plaza. Keep both the along and across axes of the strip.
  const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
  for (const piece of pieces) {
    if (piece.surface !== 'paving') continue
    for (const p of [piece.a, piece.b]) {
      if (Math.abs(length(origin, p) - edge) > 1e-6) continue
      for (const road of clipSettlementRoads(origin, edge, world.findRoad(p.x, p.y)).roads) {
        if (road.surface !== 'paving') continue
        const entering = length(road.b, p) < 1e-6
        if (!entering && length(road.a, p) >= 1e-6) continue
        phase.set(key(p), { offset: road.offset + (entering ? length(road.a, road.b) : 0), entering })
        break
      }
    }
  }
  const result: PaintedRoad[] = []
  const pending = new Set(pieces.filter(p => p.surface === 'paving'))
  for (const piece of pieces) if (piece.surface !== 'paving') result.push({ ...piece, surface: piece.surface })
  while (pending.size) {
    const before = pending.size
    for (const piece of pending) {
      const first = phase.get(key(piece.a)), last = phase.get(key(piece.b))
      if (!first && !last) continue
      const { offset, entering } = first ?? last!
      const start = first ? piece.a : piece.b, end = first ? piece.b : piece.a
      const next = offset + (entering ? 1 : -1) * length(start, end)
      if (!phase.has(key(end))) phase.set(key(end), { offset: next, entering })
      result.push({ ...piece, surface: 'paving', a: entering ? start : end, b: entering ? end : start,
        offset: entering ? offset : next })
      pending.delete(piece)
    }
    if (before === pending.size) phase.set(key(pending.values().next().value!.a), { offset: 0, entering: true })
  }
  return result
}

export function recordedBounds(network: StreetNetwork): RoadBounds | undefined {
  if ('samples' in network.footpaths) return network.footpaths.bounds
}

// Battle crops can contain streets from another district. A tile can see the same
// network from both crops. Apply its cut and its local-to-world translation once.
export function districtRoads(world: WorldSurface, districts: readonly WorldBattle[], left: number, top: number,
  width: number, height: number, battleRoads: readonly RoadPiece[] | undefined, routes?: readonly StreetNetwork[]) {
  const networks = new Map<number, StreetNetwork>()
  for (const network of routes ?? []) networks.set(network.id, network)
  for (const district of districts) {
    for (const network of district.networks ?? []) networks.set(network.id, network)
  }
  if (!networks.size) return
  const center = { x: left + width / 2, y: (top + height / 2) / projection }
  let roads = battleRoads ?? world.nearbyRoads(center.x, center.y, width, height / projection)
  const streets: PaintedRoad[] = []
  const paths: Segment[] = []
  const saved = [...networks.values()].find(network => 'samples' in network.footpaths)
  const bounds = saved && recordedBounds(saved)
  if (bounds?.opening && !battleRoads) roads = openingRoads(roads, bounds.opening)
  for (const network of networks.values()) {
    if (network.streets) {
      if (!battleRoads) roads = clipSettlementRoads(network.origin, network.edge, roads).roads
      const local = streetPieces(world, network.origin, network.edge, network.streets)
      streets.push(...(bounds && network !== saved ? local.flatMap(p => outsideRoadBounds(bounds, p)) : local))
    }
    // Checkpoints store only samples of frontage paths. Use that grid for fresh doors too.
    const { footpaths } = network
    if ('samples' in footpaths) {
      for (const sample of footpaths.samples) paths.push(sample)
    } else {
      for (const point of roadSamples(center, { width, height: height / projection }, footpaths.doors)) {
        const a = { x: point.x + center.x, y: point.y + center.y }
        if (!bounds || !inRoadBounds(bounds, a)) paths.push({ a, b: a, radius: pathWidth })
      }
    }
  }
  const matched: RoadPiece[] = []
  if (bounds && 'samples' in saved.footpaths) {
    // Reuse the material and phase of a regional segment only where the
    // checkpoint actually contains its samples.
    const key = (p: Point) => Math.round(p.x * 1e5) + ',' + Math.round(p.y * 1e5)
    const recorded = new Set(saved.footpaths.approaches.map(key))
    roads = roads.flatMap(piece => {
      const outside = outsideRoadBounds(bounds, piece)
      if (outside[0] === piece) return outside
      const samples = roadSamples(bounds.origin, bounds, [piece])
      let inside = false
      for (const p of samples) {
        const point = { x: p.x + bounds.origin.x, y: p.y + bounds.origin.y }
        if (!inRoadBounds(bounds, point)) continue
        if (!recorded.has(key(point))) return outside
        inside = true
      }
      if (!inside && !saved.streets) return outside
      matched.push(piece)
      return [piece]
    })
  }
  const nearby = segmentIndex([...roads, ...streets], 32, 48)
  const interior = bounds && !saved.streets ? segmentIndex(matched, 32, 48) : undefined
  const findRoad = bounds && interior
    ? (x: number, y: number) => inRoadBounds(bounds, { x, y }) ? interior(x, y) : nearby(x, y)
    : nearby
  if (saved && 'samples' in saved.footpaths) {
    for (const a of saved.footpaths.approaches) {
      if (segmentDepth(a.x, a.y, findRoad(a.x, a.y)) < 0) paths.push({ a, b: a, radius: pathWidth })
    }
  }
  const near = segmentIndex(paths, 16, 16)
  const footpath = (x: number, y: number) => segmentDepth(x, y, near(x, y))
  const roadAt = (x: number, y: number) => Math.max(footpath(x, y), segmentDepth(x, y, findRoad(x, y)))
  return { findRoad, bridges: bridgeRuns(roads), footpath, roadAt }
}

// Scatter groups of stones once per worker. Wrap each stone at both edges so
// adjacent crops and both inspection scales sample the same highlights.
let gravel: Int8Array | undefined

function scatterGravel() {
  const bed = new Int8Array(1024 * 512)
  const roll = random(0xb65a)
  for (let i = 0; i < 1380; i++) {
    const x = roll(1024), y = roll(512)
    const count = 1 + roll(3) * roll(5)
    for (let n = 0; n < count; n++) {
      const cx = x + roll(37) - 18, cy = y + roll(19) - 9
      const rx = 2 + roll(2 + roll(6)), ry = Math.ceil(rx * .5)
      const tilt = (roll(9) - 4) * .17, light = 6 + roll(18)
      for (let dy = -ry; dy <= ry; dy++) {
        for (let dx = -rx; dx <= rx; dx++) {
          const u = dx / rx, v = dy / ry
          if (u * u + v * v + tilt * u * v > 1) continue
          const slope = v + .48 * u
          bed[((cy + dy) & 511) * 1024 + ((cx + dx) & 1023)] = slope > .48 ? -39 : slope < -.4 ? light + 23 : light
        }
      }
    }
  }
  return bed
}

function pebble(x: number, y: number) {
  const bed = gravel ??= scatterGravel()
  return bed[((y * 4) & 511) * 1024 + ((x * 4) & 1023)] / 32
}

const courts = {
  civic: [0x655a54, 0x857469, 0xa69b8c, 0xc3b9a2, 0xe7d9b8],
  sanctum: [0x514150, 0x716273, 0x928787, 0xb5a795, 0xe8c786],
  parade: [0x534a49, 0x716261, 0x8e8079, 0xaa9b8b, 0xddc395],
  market: [0x704739, 0x8b5a44, 0xb47c55, 0xcf9b6b, 0xf0cd91],
}
const flagstones = [0x584848, 0x74605b, 0x89756a, 0xa18e7c, 0xb7a58c]

// Lay stone in the axes of the plaza, leaving the gate approaches open.
function squarePaving(piece: PaintedRoad, x: number, y: number, step: number, soil: number) {
  const role = squareKind(piece)
  if (!role) return
  const { a, b, radius } = piece
  const dx = b.x - a.x, dy = b.y - a.y
  const length = Math.hypot(dx, dy)
  const u = ((x - a.x) * dx + (y - a.y) * dy) / length - length / 2
  const v = ((y - a.y) * dx - (x - a.x) * dy) / length
  const across = radius - Math.abs(v)
  const along = length / 2 + radius * .55 - Math.abs(u)
  const edge = Math.min(across, along, (across + along - radius * .26) * Math.SQRT1_2)
  // The sanctum has a much wider apron than an ordinary square. Tile it
  // separately so road cobbles never stretch across the whole forecourt.
  if (edge < 0 && role !== 'sanctum') return
  const palette = edge < 0 ? flagstones : courts[role]
  const diamond = Math.abs(u) + Math.abs(v)
  const band = role === 'parade' ? Math.min(edge, Math.abs(Math.abs(v) - radius * .48) + 2.5) : Math.abs(edge)
  const inset = role === 'civic' ? Math.abs(diamond - radius * .57) : Infinity
  if (band < 1.5 || inset < 1.4) return palette[0]
  if (band < 4 || inset < 3) return palette[4]
  if (Math.abs(edge) < 6) return palette[1]
  const pitch = edge < 0 ? 8 : role === 'market' ? 10 : 14
  const row = Math.floor(v / pitch)
  const column = u / pitch + (row & 1) / 2
  const joint = Math.min(column - Math.floor(column), v / pitch - row)
  const light = (mix(row ^ Math.imul(Math.floor(column), 7411)) & 255) / 256
  const relief = step > 2 ? 0 : joint < .09 ? -1.4 : joint < .17 ? .85 : 0
  return tone(palette, 2.45 + light + soil * .4 + relief)
}

// Wear changes the painted edges. Keep the movement and bridge clearances independent.
export function roadColor(x: number, y: number, py: number, step: number, roads: readonly PaintedRoad[],
  footpath: number, soil: number, broad: number, noise: Grain) {
  let nearest: PaintedRoad | undefined
  let entrance: PaintedRoad | undefined
  let junction = 0
  let depth = footpath - 1.5
  let distance = 6 - footpath
  const p = { x, y }
  const reach = step >= 8 ? step * .84 : 8
  for (const piece of roads) {
    // The world index also serves tree clearance and returns many distant pieces.
    const { a, b } = piece
    const pad = piece.radius + reach
    if (x < Math.min(a.x, b.x) - pad || x > Math.max(a.x, b.x) + pad ||
      y < Math.min(a.y, b.y) - pad || y > Math.max(a.y, b.y) + pad) continue
    const d = Math.sqrt(distanceToSegmentSquared(p, a, b))
    const width = piece.street && piece.surface === 'trail' ? .8 : surfaces[piece.surface].width
    const inside = piece.radius * width - d
    if (piece.street && piece.surface === 'paving' && !squareKind(piece) && inside >= 0) entrance = piece
    if (nearest?.street && piece.street && inside > -2 && depth > -2) {
      const dx = b.x - a.x, dy = b.y - a.y
      const u = nearest.b.x - nearest.a.x, v = nearest.b.y - nearest.a.y
      if ((dx * v - dy * u) ** 2 > .12 * (dx * dx + dy * dy) * (u * u + v * v)) {
        junction = Math.max(junction, Math.min(1, (Math.min(depth, inside) + 2) / 5))
      }
    }
    if (inside <= depth) continue
    depth = inside
    nearest = piece
    distance = d
  }
  // Keep the gateway road continuous where it enters a wider market or plaza.
  if (entrance && nearest?.street && squareKind(nearest)) {
    nearest = entrance
    distance = Math.sqrt(distanceToSegmentSquared(p, entrance.a, entrance.b))
    depth = entrance.radius - distance
  }
  const surface = nearest?.surface ?? 'trail'
  const { colors, wear, variation } = surfaces[surface]
  if (step >= 8) return depth > -step * .84 ? colors[3] : undefined
  if (depth < -reach) return
  if (nearest?.street && nearest.radius >= 21) {
    const paving = squarePaving(nearest, x, y, step, soil)
    if (paving !== undefined) return paving
  }
  // Broad changes in width are shared by both sides. Smaller patches erode each edge independently.
  const radius = (depth + distance) * (1 + variation * Math.max(-1, Math.min(1, broad * 1.5)))
  const patch = noise(x / 39 + 29, py / 28)
  const grain = noise(x / 5, py / 4)
  const edge = radius - distance + 1.6 * junction + wear * (patch * .65 + grain + soil)
  // The last footsteps and their verge disappear together in the empty clearing.
  if (surface === 'trail' && x > -62 && x < 12 && Math.abs(y) < 70 && edge + grain * 2 < (62 + x) * .1) return
  const texture = soil + grain * .52
  const light = 2.95 + patch * .46 + texture - junction * (.72 + patch * .45)
  if (nearest?.surface === 'paving') {
    const stone = cobbleLight(nearest, x, y, distance / radius)
    // The outer stones keep their full silhouette. Only the mortar recedes into the ground.
    if (stone !== undefined || edge > 2.6) return tone(colors, light + ((stone ?? -1.5) - texture * .56) * (1 - .55 * junction) / Math.max(1, step))
  } else if (edge > 0) {
    let shade = light - Math.max(0, 2.3 - edge) * .54
    if (surface === 'trail') {
      if (!nearest?.street && grain + soil > .95) return
    } else if (surface === 'dirt') {
      if (Math.abs(distance - 4.5 - patch) < 1.35) shade -= .86
      if (!nearest?.street && distance < 2 && patch + grain > .93) return
    } else if (surface === 'gravel') {
      shade += step < 1 ? noise(x / 2, py / 2) * .45 + pebble(x, py) * Math.max(.35, Math.min(1.15, .95 + grain)) - .08
        : noise(Math.floor(x / 2), Math.floor(py / 2)) * .96
    }
    if (step < 1) {
      const grit = noise(x * 1.9, py * 3.1)
      shade += grit * .24
      if (surface !== 'gravel' && Math.abs(grit) > .71) shade += Math.sign(grit) * .63
    }
    return tone(colors, shade)
  }
  if (edge > -3.5 - grain * 2) return 'verge'
}

// Bake a repeating strip once per worker on first use. Four staggered rows,
// with open sides and a wrapped length. Store the slope so light stays world-aligned.
const columns = 16, cellWidth = 32, cellHeight = 24
const stride = columns * cellWidth, halfHeight = 2.5 * cellHeight
let strip: Int8Array | undefined

function bakePaving() {
  const data = new Int8Array(stride * (2 * halfHeight + 1) * 3)
  for (let y = -halfHeight; y <= halfHeight; y++) {
    const v = y / cellHeight + 1.5
    for (let x = 0; x < stride; x++) {
      const u = x / cellWidth
      let closest = Infinity, second = Infinity
      let slopeU = 0, slopeV = 0, shade = 0
      for (let j = Math.max(0, Math.round(v) - 1); j <= Math.min(3, Math.round(v) + 1); j++) {
        const stagger = (j & 1) * .5
        const col = Math.round(u - stagger)
        for (let i = col - 1; i <= col + 1; i++) {
          const hash = mix(Math.imul(i & (columns - 1), 73856093) ^ Math.imul(j, 19349663))
          const du = u - i - stagger + ((hash & 255) - 128) / 576
          const dv = v - j + ((hash >>> 8 & 255) - 128) / 540
          const d = du * du + dv * dv + ((hash >>> 16 & 255) - 128) / 2048
          if (d < closest) {
            second = closest
            closest = d
            slopeU = du
            slopeV = dv
            shade = (hash >>> 24) / 256 - .5
          } else if (d < second) second = d
        }
      }
      if (closest > .315 || second - closest < .12) continue
      const k = ((y + halfHeight) * stride + x) * 3
      data[k] = Math.round(slopeU * 128)
      data[k + 1] = Math.round(slopeV * 128)
      // Reserve zero for gaps between stones.
      data[k + 2] = Math.round((1.45 + shade * .88 - closest * 1.4) * 64)
    }
  }
  return data
}

function cobbleLight({ a, b, offset }: Extract<RoadPiece, { surface: 'paving' }>, x: number, y: number, fraction: number) {
  const row = Math.round(fraction * 2 * cellHeight)
  if (row > halfHeight) return
  const dx = b.x - a.x, dy = b.y - a.y
  const length = Math.sqrt(dx * dx + dy * dy)
  const tx = dx / length, ty = dy / length
  const along = (x - a.x) * tx + (y - a.y) * ty
  const across = (y - a.y) * tx - (x - a.x) * ty
  const column = Math.round((offset + Math.max(0, Math.min(length, along))) * cellWidth / 10) & (stride - 1)
  const k = ((halfHeight + (across < 0 ? -row : row)) * stride + column) * 3
  const data = strip ??= bakePaving()
  if (!data[k + 2]) return
  const slope = data[k] * (tx + ty) + data[k + 1] * (tx - ty)
  return data[k + 2] / 64 - 1 - slope * (1.4 / 128)
}
