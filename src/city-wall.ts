import { crossesWall, fortPoint, fortProfiles, fortRadius, worldPoint, type CityWall, type Wall } from './fort.ts'
import type { Point } from './world.ts'

type Perimeter = Pick<CityWall, 'center' | 'columns' | 'rows' | 'cuts' | 'ward' | 'cliff'>
export const cityGeometry = fortProfiles[2]
const { span, thickness } = cityGeometry
export const wardWidth = 14
export const wardExtent = wardWidth * span / 2
export type CitySection = Wall & Readonly<{
  index: number
  side: 'ne' | 'se' | 'sw' | 'nw'
  straight: boolean
  zones: number
  gate?: 'main' | 'secondary'
  post: boolean
  maxHp: number
  material: CityWall['material']
}>

const sides = ['ne', 'se', 'sw', 'nw'] as const
const corner = (city: Perimeter, i: number) => city.cuts?.[i % 4] ?? 0
const trim = (city: Perimeter, i: number) => Math.abs(corner(city, i))
const face = (city: Perimeter, i: number) => i % 2 ? city.rows : city.columns
const bevel = (city: Perimeter, i: number) => corner(city, i) < 0 ? 2 * trim(city, i) - 2 : trim(city, i) * (i % 2 ? 1 : 4 / 3)

export function sideStart(city: Perimeter, side: number) {
  let index = 0
  for (let i = 0; i < side; i++) index += face(city, i) - trim(city, i) - trim(city, i + 1) + bevel(city, i + 1)
  return index
}

// Mirror the older stone wall between split and undivided cities.
// Use the same section builder and signed distances as the outer perimeter.
const wardCuts = [[3, 0, 0, 2], [0, 2, 3, 0]]
function wardRing(center: Point, split: boolean): Perimeter {
  return { center, columns: wardWidth, rows: wardWidth, cuts: wardCuts[Number(split)] }
}
export const wardSections = sideStart(wardRing({ x: 0, y: 0 }, false), 4)
export function wardGate(split: boolean, side: number, along: number) {
  const ring = wardRing({ x: 0, y: 0 }, split)
  return sideStart(ring, side) + wardWidth / 2 + (along < 0 ? -3 : 2) - trim(ring, side)
}

export function citySectionCount(city: Perimeter): number {
  // A cliff replaces the horizontal north face, the last spans in clockwise order.
  if (city.cliff) return sideStart(city, 4) - bevel(city, 0)
  return sideStart(city, 4) + (city.ward ? wardSections + (city.ward.split ? city.columns - wardWidth : 0) : 0)
}

function facePoint(city: Perimeter, side: number, along: number, across: number) {
  const { center } = city
  const sign = side < 2 ? 1 : -1
  const u = side % 2 ? across : along, v = side % 2 ? along : -across
  return worldPoint(center, center.x + sign * u * span, center.y + sign * v * span, cityGeometry)
}

type Segment = Pick<CitySection, 'x' | 'y' | 'straight' | 'vertical' | 'side' | 'index'>
export function citySectionAt(city: Perimeter, index: number): Segment {
  if (!Number.isInteger(index) || index < 0 || index >= citySectionCount(city)) throw new RangeError(`Invalid city section ${index}`)
  let slot = index
  for (let i = 0; i < 4; i++) {
    const length = face(city, i) - trim(city, i) - trim(city, i + 1)
    const across = face(city, i + 1) / 2
    if (slot < length) {
      const along = slot + .5 + trim(city, i) - face(city, i) / 2
      return { ...facePoint(city, i, along, across), vertical: !!(i % 2), straight: false, index, side: sides[i] }
    }
    slot -= length
    const count = bevel(city, i + 1)
    if (slot < count) {
      const p = facePoint(city, i, face(city, i) / 2 - trim(city, i + 1), across)
      // A recessed flank has one vertical span at either end. Two diagonal
      // runs meet at its inward point, with the same endpoints as a flat flank.
      if (corner(city, i + 1) < 0) {
        const sign = i === 0 ? 1 : -1
        const depth = trim(city, i + 1) - 2
        if (!slot || slot === count - 1) {
          return { x: p.x, y: p.y + sign * span * (slot ? depth + 1.5 : .5),
            vertical: true, straight: true, index, side: sides[i] }
        }
        const t = slot - .5
        const first = t < depth
        return { x: p.x - sign * 24 * Math.min(t, 2 * depth - t), y: p.y + sign * (span + 18 * t),
          vertical: first, straight: false, index, side: sides[first ? i + 1 : i] }
      }
      const delta = span * (slot + .5)
      return { x: p.x + [0, -1, 0, 1][i] * delta, y: p.y + [1, 0, -1, 0][i] * delta,
        vertical: !(i % 2), straight: true, index, side: sides[i] }
    }
    slot -= count
  }
  if (slot < wardSections) return { ...citySectionAt(wardRing(city.center, !!city.ward?.split), slot), index }
  const length = (city.columns - wardWidth) / 2
  const side = slot - wardSections < length ? 0 : 2
  const along = wardWidth / 2 + (slot - wardSections) % length + .5
  return { ...facePoint(city, side, along, 0), vertical: false, straight: false, index, side: sides[side] }
}

// Bit sets identify the two regions touching a section. A breach joins them.
export const outside = 1, north = 2, south = 4, core = 8
export function citySections(city: CityWall): CitySection[] {
  const outer = sideStart(city, 4)
  return Array.from({ length: citySectionCount(city) }, (_, index) => {
    const point = citySectionAt(city, index)
    const ward = index >= outer ? city.ward : undefined
    const divider = index >= outer + wardSections
    const entrance = ward ? ward.gates.indexOf(index - outer) : city.gates.indexOf(index)
    const gate = entrance < 0 ? undefined : entrance === 0 && !ward ? 'main' : 'secondary'
    const half = city.ward?.split && fortPoint(city.center, point.x, point.y, cityGeometry).y > city.center.y ? south : north
    const zones = divider ? north | south : half | (ward ? core : outside)
    const max = ward?.maxHp ?? city.maxHp
    return {
      ...point, zones, post: city.posts.includes(index), material: ward?.material ?? city.material,
      ...(gate && { gate }), maxHp: gate ? ward ? Math.floor(max * .56) : city.gateMaxHp : max,
    }
  })
}

export function sectionGeometry(section: Wall & { straight?: boolean }) {
  return section.straight ? fortProfiles[1] : cityGeometry
}

// A reentrant corner is the union of two diagonal half-planes, clipped
// by the straight wall. The two diagonal normals are (0.6, ±0.8).
function flankGap(dx: number, dy: number, cut: number) {
  if (!cut) return Infinity
  const gap = dx - Math.abs(cut) * 24
  if (cut > 0) return gap - 5
  return Math.min(gap - 5, .6 * (gap - (-cut - 2) * 24) + .8 * Math.abs(dy) - 4)
}

export function cityClearance(city: Perimeter, x: number, y: number): number {
  const { center, columns, rows, cuts } = city
  const p = fortPoint(center, x, y, cityGeometry)
  const gap = (Math.min(columns * span / 2 - Math.abs(p.x - center.x),
    rows * span / 2 - Math.abs(p.y - center.y)) - thickness / 2) / fortRadius(cityGeometry, 1)
  if (!cuts) return gap
  const w = columns * span / 2, h = rows * span / 2
  const dx = x - center.x, dy = y - center.y
  return Math.min(gap,
    cuts[0] ? dy + (w + h) / 2 - cuts[0] * 18 - 5 : Infinity,
    flankGap((w + h) * 2 / 3 - dx, dy - (w - h) / 2, cuts[1]),
    cuts[2] ? (w + h) / 2 - dy - cuts[2] * 18 - 5 : Infinity,
    flankGap((w + h) * 2 / 3 + dx, dy + (w - h) / 2, cuts[3]))
}

export function insideCity(city: Perimeter, x: number, y: number, size: number): boolean {
  return cityClearance(city, x, y) >= size
}

export function wardClearance(city: Perimeter, x: number, y: number) {
  if (!city.ward) return Infinity
  const p = fortPoint(city.center, x, y, cityGeometry)
  const u = Math.abs(p.x - city.center.x), v = Math.abs(p.y - city.center.y)
  const gap = Math.abs(cityClearance(wardRing(city.center, city.ward.split), x, y) + 4) - 5
  return city.ward.split && u >= wardExtent ? Math.min(gap, v / 1.25 - 4) : gap
}

export function districtAt(city: Perimeter, x: number, y: number) {
  if (!insideCity(city, x, y, -4)) return outside
  const p = fortPoint(city.center, x, y, cityGeometry)
  if (city.ward && insideCity(wardRing(city.center, city.ward.split), x, y, -4)) return core
  return city.ward?.split && p.y > city.center.y ? south : north
}

export function cityZones(city: Perimeter, x: number, y: number, size: number) {
  const gap = cityClearance(city, x, y)
  if (gap < -size - 10) return outside
  const edge = gap < size ? outside : 0
  if (!city.ward) return edge | north
  const p = fortPoint(city.center, x, y, cityGeometry)
  const v = p.y - city.center.y
  const depth = cityClearance(wardRing(city.center, city.ward.split), x, y)
  const margin = fortRadius(cityGeometry, size) + 5
  if (depth > size) return core
  return edge | (depth >= -size - 10 ? core : 0) | (!city.ward.split || v <= margin ? north : 0)
    | (city.ward.split && v >= -margin ? south : 0)
}

export function crossesCityWall(sections: readonly Wall[], start: Point, end: Point, size: number): boolean {
  return sections.some(section => crossesWall(section, start, end, Math.max(size, 1e-8), sectionGeometry(section)))
}
