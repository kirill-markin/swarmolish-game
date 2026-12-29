import { crossesWall, fortPoint, fortProfiles, fortRadius, worldPoint, type CityWall, type Wall } from './fort.ts'
import type { Point } from './world.ts'

type Perimeter = Pick<CityWall, 'center' | 'columns' | 'rows'>

// Arena v3 uses profile 2's axes and modules, independent of the keep profile.
// Number clockwise from the north corner. Gates occupy slots, never shifting indices.
export const cityGeometry = fortProfiles[2]
export type CitySection = Wall & Readonly<{
  index: number
  side: 'ne' | 'se' | 'sw' | 'nw'
  gate?: 'main' | 'secondary'
  post: boolean
  maxHp: number
}>

export function citySectionCount({ columns, rows }: Perimeter): number {
  return 2 * (columns + rows)
}

export function citySectionAt(city: Perimeter, index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= citySectionCount(city)) throw new RangeError(`Invalid city section ${index}`)
  const { center, columns, rows } = city
  const { span } = cityGeometry
  const opposite = index >= columns + rows
  const slot = opposite ? index - columns - rows : index
  const vertical = slot >= columns
  const direction = opposite ? -1 : 1
  const u = vertical ? columns / 2 : slot + .5 - columns / 2
  const v = vertical ? slot - columns + .5 - rows / 2 : -rows / 2
  const point = worldPoint(center, center.x + direction * u * span, center.y + direction * v * span, cityGeometry)
  const side: CitySection['side'] = opposite ? (vertical ? 'nw' : 'sw') : (vertical ? 'se' : 'ne')
  return { ...point, vertical, index, side }
}

export function citySections(city: CityWall): CitySection[] {
  return Array.from({ length: citySectionCount(city) }, (_, index) => {
    const entrance = city.gates.indexOf(index)
    const gate = entrance < 0 ? undefined : entrance === 0 ? 'main' : 'secondary'
    return {
      ...citySectionAt(city, index), post: city.posts.includes(index),
      ...(gate && { gate }), maxHp: gate ? city.gateMaxHp : city.maxHp,
    }
  })
}

// Signed world-space clearance from the inner face, positive inside.
// The enclosure stays defined across gates and breaches.
export function cityClearance({ center, columns, rows }: Perimeter, x: number, y: number): number {
  const local = fortPoint(center, x, y, cityGeometry)
  const { span, thickness } = cityGeometry
  return (Math.min(columns * span / 2 - Math.abs(local.x - center.x),
    rows * span / 2 - Math.abs(local.y - center.y)) - thickness / 2) / fortRadius(cityGeometry, 1)
}

export function insideCity(city: Perimeter, x: number, y: number, size: number): boolean {
  return cityClearance(city, x, y) >= size
}

// Supply just the solid sections for the query, excluding open gates and breaches.
export function crossesCityWall(sections: readonly Wall[], start: Point, end: Point, size: number): boolean {
  // A sight line exactly on the seam between two modules must still hit the wall.
  return sections.some(section => crossesWall(section, start, end, Math.max(size, 1e-8), cityGeometry))
}
