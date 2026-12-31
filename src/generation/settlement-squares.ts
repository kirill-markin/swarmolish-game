import { citySections, crossesCityWall, insideCity } from '../city-wall.ts'
import { crossesWater, moatGeometry, type CityWall, type Fort } from '../fort.ts'
import { distanceToSegmentSquared, type Street } from '../terrain.ts'
import type { Point } from '../world.ts'
import type { WorldSite } from './world-network.ts'

export const sanctumRadius = 120

export function squareKind({ radius, surface }: Pick<Street, 'radius' | 'surface'>) {
  if (surface !== 'paving' || radius < 21) return
  if (radius === sanctumRadius) return 'sanctum'
  return radius >= 52 ? 'parade' : radius >= 40 ? 'market' : 'civic'
}

export function districtSquare(a: Point, b: Point, radius: number): Street {
  return { a, b, radius, kind: 'main', surface: 'paving' }
}

// Positive offsets face the camera. Leave a clear lane down the middle.
export function squarePoint({ a, b }: Street, fraction: number, offset: number): Point {
  const dx = b.x - a.x, dy = b.y - a.y
  const shift = (dx < 0 ? -offset : offset) / Math.hypot(dx, dy)
  return { x: a.x + dx * fraction - dy * shift, y: a.y + dy * fraction + dx * shift }
}

export function squareStalls(s: Street) {
  return [.25, .5, .75].map(t => squarePoint(s, t, s.radius + 22))
}

export function settlementSquares(site: WorldSite, streets: Street[], city: CityWall | undefined, fort: Fort | undefined): Street[] {
  const { scale } = site.footprint
  if (!city || city.bastion || site.cliff || site.kind === 'Outpost') return streets
  if ((scale === 'town' || scale === 'village') && site.seed % 3 === 0) return streets
  if (scale === 'citadel' && Math.min(city.columns, city.rows) < 21) return streets
  const moat = fort && moatGeometry(fort, city.center)
  const walls = citySections(city)
  const candidates = streets.filter(({ a, b }) => {
    const length = Math.hypot(a.x - b.x, a.y - b.y)
    return length >= 60 && length < 190 && insideCity(city, a.x, a.y, 26) && insideCity(city, b.x, b.y, 26)
  })
  const squares = new Map<Street, number>()
  for (const radius of scale === 'citadel' ? [40, 26] : [scale === 'town' && site.seed % 2 ? 40 : 24]) {
    const square = candidates.find(({ a, b }) =>
      distanceToSegmentSquared(city.center, a, b) > (radius + 43) ** 2
      && !crossesCityWall(walls, a, b, radius + 2)
      && !(fort && crossesCityWall(fort.walls, a, b, radius + 2))
      && !(moat && crossesWater(moat, a.x, a.y, b.x, b.y, radius + 2))
      && [...squares.keys()].every(s => distanceToSegmentSquared(a, s.a, s.b) > 160 ** 2 && distanceToSegmentSquared(b, s.a, s.b) > 160 ** 2))
    if (square) squares.set(square, radius)
  }
  return streets.map(s => squares.has(s) ? { ...s, radius: squares.get(s)!, surface: 'paving', kind: 'main' } : s)
}
