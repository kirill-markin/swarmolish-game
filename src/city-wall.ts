import { crossesWall, currentFortProfile, diagonalStep, fortPoint, outworks, fortProfiles, fortRadius, worldPoint, type CityWall, type Wall } from './fort.ts'
import type { Point } from './world.ts'

type Extension = { from: number, to: number, depth: number, step?: never, left?: never, right?: never }
type Perimeter = Pick<CityWall, 'profile' | 'center' | 'columns' | 'rows' | 'cuts' | 'ward' | 'cliff' | 'bastion' | 'expansion' | 'growthSide' | 'winding' | 'outwork' | 'additionalOutworks'> & {
  annex?: number
  extensions?: Partial<Record<number, Extension>>
}
export const cityGeometry = fortProfiles[currentFortProfile]
export const perimeterGeometry = (city: Pick<Perimeter, 'profile'> | undefined) => fortProfiles[city?.profile ?? 2]
const verticalGeometry = Object.freeze({ ...fortProfiles[1], span: 2 * diagonalStep })
const { span, thickness } = cityGeometry
export const grandBlock = [52, 48] as const
export function isGrandMetropolis(city: Pick<CityWall, 'columns' | 'rows'>) {
  return city.columns + city.rows === grandBlock[0] + grandBlock[1]
}

export const wardWidth = 14
export const wardExtent = wardWidth * span / 2
export type CitySection = Wall & Readonly<{
  profile: 2 | 3
  index: number
  side: 'ne' | 'se' | 'sw' | 'nw'
  straight: boolean
  zones: number
  gate?: 'main' | 'secondary'
  post: boolean
  archer?: true
  maxHp: number
  material: CityWall['material']
}>

const sides = ['ne', 'se', 'sw', 'nw'] as const
const corner = (city: Perimeter, i: number) => city.cuts?.[i % 4] ?? 0
const trim = (city: Perimeter, i: number) => Math.abs(corner(city, i))
const face = (city: Perimeter, i: number) => i % 2 ? city.rows : city.columns
const bevel = (city: Perimeter, i: number) => corner(city, i) < 0 ? 2 * trim(city, i) - 2 : trim(city, i) * (i % 2 ? 1 : 4 / 3)

// Wing dimensions are in spans on the face's local axis. A return must land on
// a seam even on an odd-length face. Keep the outer road inside the district.
export function cityWing(city: Perimeter, side: number) {
  if (city.extensions) return city.extensions[side]
  if (city.annex === side) return { from: -4, to: 4, depth: annexDepth }
  if (!city.bastion) return
  const length = face(city, side)
  const seed = city.expansion
  if (!seed) {
    const rear = corner(city, 1) < 0
    const original = city.columns > city.rows ? rear ? 0 : 2 : rear ? 1 : 3
    if (side !== original) return
    const half = 7 - (length % 2) / 2
    return { from: -half, to: half, depth: 6 }
  }
  const elongated = Math.max(city.columns, city.rows) >= 45
  const main = city.growthSide ?? (elongated ? (seed & 2) + Number(city.columns > city.rows) : seed % 4)
  const offset = (seed >> 2) & 3
  const other = (main + (elongated ? 2 : city.winding && !offset ? 1 : offset)) % 4
  if (side !== main && side !== other) return
  const shift = side === main ? 4 : 6
  const broad = (seed >> shift) & 1
  const right = (seed >> (shift + 1)) & 1
  const half = Math.floor(length / 2)
  const spur = city.growthSide === side && (elongated || (seed & 8) !== 0)
  if (city.winding) {
    // Fit the gate street and its turn inside the circular road cut. Farther
    // projections taper sooner, with a second row of lots across the base.
    const extension = isGrandMetropolis(city) ? 6 : 0
    const tip = extension + (side === main ? 36 + seed % 3 : elongated ? 28 : 30 + seed % 3)
    const long = side === main ? 11 : 14
    const short = broad ? 8 : 4
    const reach = Math.ceil(face(city, side + 1) / 2)
    const parity = (length % 2) / 2
    const low = half - trim(city, side) - 1
    const high = half - trim(city, side + 1) - 1
    const from = parity - Math.min(low - 1, right ? short : long)
    const to = Math.min(high - 1, right ? long : short) - parity
    const shoulder = side === main ? 6 : 4
    return { from, to, depth: tip - reach, step: extension + (side === main ? 30 : 26) - reach,
      left: Math.max(parity - low, from - (right ? shoulder : 1)),
      right: Math.min(high - parity, to + (right ? 1 : shoulder)) }
  }
  const short = spur ? 2 : elongated ? broad ? 7 : 4 : broad ? 8 : 0
  const long = spur ? 5 : elongated ? 9 : 13
  const leftLimit = Math.min(half - trim(city, side) - 2, right ? short : long)
  const rightLimit = Math.min(half - trim(city, side + 1) - 2, right ? long : short)
  const tip = spur ? 29 : elongated ? 28 : side === main ? 26 : 25
  const depth = tip - Math.ceil(face(city, side + 1) / 2)
  const parity = (length % 2) / 2
  const from = -leftLimit + parity, to = rightLimit - parity
  if (city.growthSide === undefined) return { from, to, depth }
  // One side of the district broadens into a yard before the narrower gate street.
  const room = right ? half - trim(city, side) - leftLimit : half - trim(city, side + 1) - rightLimit
  const shoulder = Math.min(5 + (seed % 4), room - 1)
  const step = Math.floor(depth * .55)
  return { from, to, depth, step, left: right ? from - shoulder : from, right: right ? to : to + shoulder }
}

export function faceLength(city: Perimeter, i: number) {
  return face(city, i) - trim(city, i) - trim(city, i + 1) + 2 * (cityWing(city, i)?.depth ?? 0)
}

export function sideStart(city: Perimeter, side: number) {
  let index = 0
  for (let i = 0; i < side; i++) index += faceLength(city, i) + bevel(city, i + 1)
  return index
}

// Successive walls leave more space on the side facing gentler terrain.
function oldTown(city: Perimeter, extra: number) {
  const side = city.growthSide
  if (side === undefined) return city.center
  const flank = Math.min(2, face(city, side) / 2 - 17.5)
  return facePoint(city, side, city.expansion! & 4 ? flank : -flank, -4 - extra)
}

export function keepCenter(city: Perimeter) {
  return oldTown(city, 2)
}

const wardCuts = [[3, 0, 0, 2], [0, 2, 3, 0]]
export const annexDepth = 4
function wardShape(split: boolean, annex?: number) {
  return { center: { x: 0, y: 0 }, columns: wardWidth, rows: wardWidth, cuts: wardCuts[Number(split)], annex }
}

function wardRing(city: Perimeter, split: boolean): Perimeter {
  return { ...wardShape(split, city.growthSide), center: keepCenter(city), profile: city.profile }
}

export const wardSections = sideStart(wardShape(false), 4)
export function wardCount(growthSide: number | undefined) {
  return wardSections + (growthSide === undefined ? 0 : 2 * annexDepth)
}

export function wardGate(split: boolean, side: number, along: number, annex?: number) {
  const ring = wardShape(split, annex)
  const offset = annex === side ? annexDepth : 0
  return sideStart(ring, side) + offset + wardWidth / 2 + (along < 0 ? -3 : 2) - trim(ring, side)
}

// Stagger the middle gates across the plaza from the inner gates.
const beltWidth = 26
export const beltExtent = beltWidth * span / 2
const belts = new WeakMap<Perimeter, Perimeter>()

function gateOffset(city: Perimeter, side: number) {
  return city.ward!.gates.includes(wardGate(false, side, -1, city.growthSide)) ? 2 : -3
}

export function belt(city: Perimeter): Perimeter {
  const cached = belts.get(city)
  if (cached) return cached
  const east = city.cuts?.[1] && city.cuts[1] < 0
  const cuts = city.growthSide === undefined ? east ? [6, 3, 3, 5] : [3, 5, 6, 3]
    : [city.expansion! & 1 ? 6 : 3, east ? 6 : 1, city.expansion! & 2 ? 3 : 6, east ? 1 : 6]
  const ring: Perimeter = { center: oldTown(city, 0), profile: city.profile, columns: beltWidth, rows: beltWidth, cuts }
  if (city.winding) {
    const main = city.growthSide!, seed = city.expansion!
    // The keep leans away from the long wing. Reserve the gap beyond its bridge for the parade ground.
    const flank = (main + (seed & 4 ? 3 : 1)) % 4
    const extensions: Partial<Record<number, Extension>> = {}
    function extend(side: number, depth: number) {
      const next = (side + 1) % 4
      cuts[side] = Math.min(3, cuts[side])
      cuts[next] = Math.min(3, cuts[next])
      const reach = 6 + (seed >> side) % 3
      const tail = 1 + (seed >> (side + 2)) % 5
      extensions[side] = gateOffset(city, side) < 0
        ? { from: -reach, to: tail, depth } : { from: -tail, to: reach, depth }
    }
    extend(main, Math.min(5 + seed % 3, Math.floor(face(city, main + 1) / 2) - 16))
    if (seed & 24) extend(flank, Math.min(2 + (seed >> 5) % 3, Math.floor(face(city, main) / 2) - 16))
    ring.extensions = extensions
  }
  belts.set(city, ring)
  return ring
}

export function beltGates(city: CityWall) {
  const ring = belt(city)
  return sides.map((_, face) => {
    return sideStart(ring, face) + beltWidth / 2 + gateOffset(city, face) - trim(ring, face) + (cityWing(ring, face)?.depth ?? 0)
  })
}

function mainSections(city: Perimeter): number {
  // A cliff replaces the horizontal north face, the last spans in clockwise order.
  if (city.bastion) return sideStart(city, 4) + wardCount(city.growthSide) + sideStart(belt(city), 4)
  if (city.cliff) return sideStart(city, 4) - bevel(city, 0)
  return sideStart(city, 4) + (city.ward ? wardSections + (city.ward.split ? city.columns - wardWidth : 0) : 0)
}

export function citySectionCount(city: Perimeter): number {
  return outworks(city).reduce((total, yard) => total + sideStart(yard, 4), mainSections(city))
}

function facePoint(city: Perimeter, side: number, along: number, across: number) {
  const { center } = city
  const sign = side < 2 ? 1 : -1
  const u = side % 2 ? across : along, v = side % 2 ? along : -across
  return worldPoint(center, center.x + sign * u * span, center.y + sign * v * span, perimeterGeometry(city))
}

type Segment = Pick<CitySection, 'x' | 'y' | 'straight' | 'vertical' | 'side' | 'index'>
export function citySectionAt(city: Perimeter, index: number): Segment {
  if (!Number.isInteger(index) || index < 0) throw new RangeError(`Invalid city section ${index}`)
  const main = mainSections(city)
  if (index >= main) {
    let slot = index - main
    for (const yard of outworks(city)) {
      const length = sideStart(yard, 4)
      if (slot < length) return { ...citySectionAt(yard, slot), index }
      slot -= length
    }
    throw new RangeError(`Invalid city section ${index}`)
  }
  let slot = index
  for (let i = 0; i < 4; i++) {
    const length = faceLength(city, i)
    const across = face(city, i + 1) / 2
    if (slot < length) {
      let along = slot + .5 + trim(city, i) - face(city, i) / 2
      let distance = across, side = i
      const wing = cityWing(city, i)
      if (wing) {
        const { from, to, depth } = wing
        const { left = from, right = to, step = 0 } = wing
        if (along > right + 2 * depth) along -= 2 * depth
        else if (along > right + 2 * depth - step) {
          distance += right + 2 * depth - along
          along = right
          side = (i + 1) % 4
        } else if (along > to + 2 * depth - step) {
          distance += step
          along -= 2 * depth - step
        } else if (along > to + depth) {
          distance += to + 2 * depth - along
          along = to
          side = (i + 1) % 4
        } else if (along > from + depth) {
          distance += depth
          along -= depth
        } else if (along > from + step) {
          distance += along - from
          along = from
          side = (i + 3) % 4
        } else if (along > left + step) {
          distance += step
          along -= step
        } else if (along > left) {
          distance += along - left
          along = left
          side = (i + 3) % 4
        }
      }
      return { ...facePoint(city, i, along, distance), vertical: !!(side % 2), straight: false, index, side: sides[side] }
    }
    slot -= length
    const count = bevel(city, i + 1)
    if (slot < count) {
      const { stepY } = perimeterGeometry(city)
      const p = facePoint(city, i, face(city, i) / 2 - trim(city, i + 1), across)
      // A recessed flank has one vertical span at either end. Two diagonal
      // runs meet at its inward point, with the same endpoints as a flat flank.
      if (corner(city, i + 1) < 0) {
        const sign = i === 0 ? 1 : -1
        const depth = trim(city, i + 1) - 2
        if (!slot || slot === count - 1) {
          return { x: p.x, y: p.y + sign * 2 * stepY * (slot ? depth + 1.5 : .5),
            vertical: true, straight: true, index, side: sides[i] }
        }
        const t = slot - .5
        const first = t < depth
        return { x: p.x - sign * diagonalStep * Math.min(t, 2 * depth - t), y: p.y + sign * stepY * (2 + t),
          vertical: first, straight: false, index, side: sides[first ? i + 1 : i] }
      }
      const delta = (i % 2 ? span : 2 * stepY) * (slot + .5)
      return { x: p.x + [0, -1, 0, 1][i] * delta, y: p.y + [1, 0, -1, 0][i] * delta,
        vertical: !(i % 2), straight: true, index, side: sides[i] }
    }
    slot -= count
  }
  const count = wardCount(city.growthSide)
  if (slot < count) return { ...citySectionAt(wardRing(city, !!city.ward?.split), slot), index }
  if (city.bastion) return { ...citySectionAt(belt(city), slot - count), index }
  const length = (city.columns - wardWidth) / 2
  const side = slot - wardSections < length ? 0 : 2
  const along = wardWidth / 2 + (slot - wardSections) % length + .5
  return { ...facePoint(city, side, along, 0), vertical: false, straight: false, index, side: sides[side] }
}

// Bit sets identify the two regions touching a section. A breach joins them.
export const outside = 1, north = 2, south = 4, core = 8, outwork = 16
export const outworkZone = (index: number) => outwork << index
export const outworkMask = outworkZone(4) - outwork
export function citySections(city: CityWall): CitySection[] {
  const outer = sideStart(city, 4)
  const beltStart = outer + wardCount(city.growthSide)
  const middle = city.bastion ? beltGates(city) : undefined
  const sections = Array.from({ length: mainSections(city) }, (_, index): CitySection => {
    const point = citySectionAt(city, index)
    const post = city.posts.includes(index)
    const ward = index >= outer ? city.ward : undefined
    const divider = index >= beltStart
    const entrance = divider && middle ? middle.indexOf(index - beltStart)
      : ward ? ward.gates.indexOf(index - outer) : city.gates.indexOf(index)
    const gate = entrance < 0 ? undefined : entrance === 0 && !ward ? 'main' : 'secondary'
    const half = city.bastion && ward ? south : city.ward?.split && fortPoint(city.center, point.x, point.y, perimeterGeometry(city)).y > city.center.y ? south : north
    const zones = divider ? north | south : half | (ward ? core : outside)
    const max = ward?.maxHp ?? city.maxHp
    return {
      ...point, profile: city.profile ?? 2, zones, post, ...(post && !point.straight && !gate && { archer: true as const }), material: ward?.material ?? city.material,
      ...(gate && { gate }), maxHp: gate ? ward ? Math.floor(max * .56) : city.gateMaxHp : max,
    }
  })
  for (const [i, yard] of outworks(city).entries()) {
    for (const section of citySections(yard)) {
      sections.push({ ...section, index: sections.length, zones: outside | outworkZone(i),
        ...(section.gate && { gate: 'secondary' }) })
    }
  }
  return sections
}

export function sectionGeometry(section: Wall & { straight?: boolean, profile?: CitySection['profile'] }) {
  if (!section.straight) return fortProfiles[section.profile ?? currentFortProfile]
  return section.vertical && section.profile === 3 ? verticalGeometry : fortProfiles[1]
}

// A reentrant corner is the union of two diagonal half-planes, clipped
// by the straight wall.
function flankGap(dx: number, dy: number, cut: number, geometry: typeof cityGeometry) {
  if (!cut) return Infinity
  const gap = dx - Math.abs(cut) * diagonalStep
  if (cut > 0) return gap - 5
  const notch = gap - (-cut - 2) * diagonalStep
  return Math.min(gap - 5, (geometry.scaleX * notch + geometry.scaleY * Math.abs(dy) - thickness / 2) / geometry.radiusScale)
}

export function cityClearance(city: Perimeter, x: number, y: number): number {
  const { center, columns, rows, cuts } = city
  const geometry = perimeterGeometry(city)
  const p = fortPoint(center, x, y, geometry)
  let gap = (Math.min(columns * span / 2 - Math.abs(p.x - center.x),
    rows * span / 2 - Math.abs(p.y - center.y)) - thickness / 2) / geometry.radiusScale
  if (cuts) {
    const rise = (columns + rows) * geometry.stepY / 2, offset = (columns - rows) * geometry.stepY / 2
    const reach = (columns + rows) * diagonalStep / 2
    const dx = x - center.x, dy = y - center.y
    gap = Math.min(gap,
      cuts[0] ? dy + rise - cuts[0] * geometry.stepY - 5 : Infinity,
      flankGap(reach - dx, dy - offset, cuts[1], geometry),
      cuts[2] ? rise - dy - cuts[2] * geometry.stepY - 5 : Infinity,
      flankGap(reach + dx, dy + offset, cuts[3], geometry))
  }
  if (!city.bastion && city.annex === undefined && !city.extensions) return gap
  const u = p.x - center.x, v = p.y - center.y
  for (let side = 0; side < 4; side++) {
    const wing = cityWing(city, side)
    if (!wing) continue
    const sign = side < 2 ? 1 : -1
    const across = (side % 2 ? u : -v) * sign
    const along = (side % 2 ? v : u) * sign
    const lip = face(city, side + 1) * span / 2
    const room = Math.min(lip + wing.depth * span - across, across,
      wing.to * span - along, along - wing.from * span)
    gap = Math.max(gap, (room - thickness / 2) / geometry.radiusScale)
    if (wing.step) {
      const yard = Math.min(lip + wing.step * span - across, across,
        wing.right * span - along, along - wing.left * span)
      gap = Math.max(gap, (yard - thickness / 2) / geometry.radiusScale)
    }
  }
  return gap
}

export function insideCity(city: Perimeter, x: number, y: number, size: number): boolean {
  return cityClearance(city, x, y) >= size
}

// These point queries also run for each moving soldier. Avoid allocating a list of forts.
function yardAt(city: Perimeter, index: number) {
  return index ? city.additionalOutworks?.[index - 1] : city.outwork
}

export function wardClearance(city: Perimeter, x: number, y: number) {
  let perimeter = Infinity
  for (let i = 0, yard = city.outwork; yard; yard = yardAt(city, ++i)) {
    perimeter = Math.min(perimeter, Math.abs(cityClearance(yard, x, y) + thickness / 2) - thickness / 2)
  }
  if (!city.ward) return perimeter
  const geometry = perimeterGeometry(city)
  const p = fortPoint(city.center, x, y, geometry)
  const u = Math.abs(p.x - city.center.x), v = Math.abs(p.y - city.center.y)
  const gap = Math.min(perimeter, Math.abs(cityClearance(wardRing(city, city.ward.split), x, y) + thickness / 2 / geometry.radiusScale) - thickness / 2)
  if (city.bastion) return Math.min(gap, Math.abs(cityClearance(belt(city), x, y) + thickness / 2 / geometry.radiusScale) - thickness / 2)
  return city.ward.split && u >= wardExtent ? Math.min(gap, (v - thickness / 2) / geometry.radiusScale) : gap
}

export function districtAt(city: Perimeter, x: number, y: number) {
  const geometry = perimeterGeometry(city)
  const centerline = -thickness / 2 / geometry.radiusScale
  for (let i = 0, yard = city.outwork; yard; yard = yardAt(city, ++i)) {
    if (insideCity(yard, x, y, centerline)) return outworkZone(i)
  }
  if (!insideCity(city, x, y, centerline)) return outside
  const p = fortPoint(city.center, x, y, geometry)
  if (city.ward && insideCity(wardRing(city, city.ward.split), x, y, centerline)) return core
  if (city.bastion) return insideCity(belt(city), x, y, centerline) ? south : north
  return city.ward?.split && p.y > city.center.y ? south : north
}

export function cityZones(city: Perimeter, x: number, y: number, size: number) {
  let zones = mainZones(city, x, y, size)
  for (let i = 0, yard = city.outwork; yard; yard = yardAt(city, ++i)) {
    const gap = cityClearance(yard, x, y)
    if (gap >= size) return outworkZone(i)
    if (gap >= -size - 10) zones |= outworkZone(i)
  }
  return zones
}

function mainZones(city: Perimeter, x: number, y: number, size: number) {
  const gap = cityClearance(city, x, y)
  if (gap < -size - 10) return outside
  const edge = gap < size ? outside : 0
  if (!city.ward) return edge | north
  const geometry = perimeterGeometry(city)
  const p = fortPoint(city.center, x, y, geometry)
  const v = p.y - city.center.y
  const depth = cityClearance(wardRing(city, city.ward.split), x, y)
  const margin = fortRadius(geometry, size) + 5
  if (depth > size) return core
  if (city.bastion) {
    const middle = cityClearance(belt(city), x, y)
    return edge | (middle <= size ? north : 0) | (middle >= -size - 10 ? south : 0) | (depth >= -size - 10 ? core : 0)
  }
  return edge | (depth >= -size - 10 ? core : 0) | (!city.ward.split || v <= margin ? north : 0)
    | (city.ward.split && v >= -margin ? south : 0)
}

export function crossesCityWall(sections: readonly Wall[], start: Point, end: Point, size: number): boolean {
  return sections.some(section => crossesWall(section, start, end, Math.max(size, 1e-8), sectionGeometry(section)))
}
