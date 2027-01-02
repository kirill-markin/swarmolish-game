import { settlementMoat } from '../city-moat.ts'
import { biomeFor } from '../content/biomes.ts'
import type { ground } from '../content/ground.ts'
import type { Ornament } from '../content/ornaments.ts'
import { overlapsWater } from '../fort.ts'
import { cellAt, distanceToSegmentSquared, moatObstruction, pathWidth, trailWidth, walkable, type Ground } from '../terrain.ts'
import type { Level, Point } from '../world.ts'

type OrnamentHit = Pick<Ornament, 'species' | 'variant'>
export type GroundPoint = Point & { raised?: true | OrnamentHit }
type Surface = Ground | 'road'
export type GroveHit = { ground: typeof ground.tree | typeof ground.needle, pine: boolean, variant: number }
export type GroundHit = Surface | OrnamentHit | GroveHit | undefined

// Before the atlas arrives, the opening or restored level paints its own local grid.
export function inspectLevelGround(level: Level, point: Point): Surface | undefined {
  const { x, y } = point
  const { terrain, width, height, fort } = level
  if (x < -width / 2 || x >= width / 2 || y < -height / 2 || y >= height / 2) return
  const moat = fort && settlementMoat(fort, level.buildings[fort.keep], level.cityWall)
  if (moat && overlapsWater(moat, x, y, 0)) return biomeFor(level.biome).landscape.liquid
  if (!terrain) return biomeFor(level.biome).landscape.lowland
  const liquid = terrain.moats && moatObstruction(terrain.moats, x, y, x, y, 0)
  if (liquid) return liquid
  const cell = terrain.cells[cellAt(level, x, y)]
  if (!walkable(cell)) return cell
  if (terrain.streets?.some(({ a, b, radius }) => distanceToSegmentSquared(point, a, b) <= radius ** 2)
    || terrain.trail.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 <= trailWidth ** 2)
    || terrain.paths?.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 <= pathWidth ** 2)) return 'road'
  return cell
}
