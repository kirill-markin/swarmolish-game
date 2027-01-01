import { cityClearance, type CitySection } from '../city-wall.ts'
import type { CityWall } from '../fort.ts'
import type { Street } from '../terrain.ts'
import type { Point } from '../world.ts'
import { mix } from './campaign-base.ts'
import type { Prop } from './neighborhood.ts'
import { squareKind, squarePoint } from './settlement-squares.ts'

type Feature = Prop['kind'] | 'ornament'
const courts = {
  market: ['stall', 'cart', 'stall', 'crate', 'sign'],
  garrison: ['fence', 'yard', 'cart', 'lamp'],
  workshop: ['cart', 'crate', 'yard', 'fence'],
  plaza: ['well', 'planter', 'bench', 'lamp'],
  garden: ['ornament', 'bench', 'ornament', 'planter'],
  farm: ['cart', 'fence', 'ornament', 'yard'],
} as const satisfies Record<string, readonly Feature[]>
const styles = Object.values(courts)

export function courtyards(seed: number, city: CityWall, walls: CitySection[], streets: readonly Street[],
  sites: readonly (Point & { art: string })[], fits: (p: Point, kind: Feature) => boolean) {
  const anchors: Point[] = []
  const limit = Math.min(12, Math.ceil(sites.length / 12))
  const style = styles[mix(seed ^ 0x7d89) % styles.length]
  const placed: (Point & { kind: Feature })[] = []
  const near = (a: Point, b: Point, r: number) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < r * r

  // Grow short groups around a single anchor. Their maximum reach keeps adjacent courts apart.
  function court(at: Point, angle: number) {
    const x = Math.round(at.x), y = Math.round(at.y)
    if (anchors.length >= limit || anchors.some(p => near(p, at, 165)) || cityClearance(city, x, y) < 27) return
    const key = mix(seed ^ Math.imul(x, 317) ^ Math.imul(y, 1297))
    const market = sites.some(p => p.art === 'market' && near(p, at, 176))
    const theme = market ? courts.market : key % 3 ? style : styles[mix(key) % styles.length]
    const group: typeof placed = []
    function add(p: Point, kind: Feature) {
      if (group.some(q => near(q, p, 39)) || cityClearance(city, p.x, p.y) < 24 || !fits(p, kind)) return false
      group.push({ ...p, kind })
      return true
    }
    if (!add({ x, y }, theme[0])) return
    const count = market ? theme.length : Math.min(theme.length, 3 + (key >>> 8) % 3)
    for (let i = 1; i < count; i++) {
      const companion = 1 + (i - 1 + (key >>> 16)) % (theme.length - 1)
      for (let j = 0; j < 7; j++) {
        const roll = mix(key ^ (i * 13 + j))
        const bearing = angle + (i + j) * 2.4 + (roll % 29 - 14) * .023
        const r = 40 + (roll >>> 8) % 25
        const p = { x: x + Math.round(r * Math.cos(bearing)), y: y + Math.round(r * Math.sin(bearing)) }
        if (add(p, theme[companion])) break
      }
    }
    if (group.length < 2) return
    anchors.push({ x, y })
    placed.push(...group)
  }
  for (const site of sites) {
    if (site.art !== 'market' || anchors.length >= limit) continue
    for (const sign of [-1, 1]) court({ x: site.x + 52 * sign, y: site.y + 52 }, sign * Math.PI / 4)
  }
  for (const wall of walls) {
    if (anchors.length >= limit) break
    if (wall.straight || wall.gate || wall.index % 2) continue
    const dx = wall.side === 'ne' || wall.side === 'se' ? -32 : 32
    const dy = wall.side === 'ne' || wall.side === 'nw' ? 32 : -32
    court({ x: wall.x + dx, y: wall.y + dy }, Math.atan2(dx, -dy))
  }
  for (const s of streets) {
    if (anchors.length >= limit) break
    if (squareKind(s) || Math.hypot(s.a.x - s.b.x, s.a.y - s.b.y) < 110) continue
    for (const side of [-1, 1]) {
      court(squarePoint(s, .5, side * (s.radius + 78)), Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x))
    }
  }
  return placed
}
