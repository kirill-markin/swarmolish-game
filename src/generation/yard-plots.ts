import { settlementMoat } from '../city-moat.ts'
import { cityClearance, cityGeometry, wardClearance } from '../city-wall.ts'
import { biomeFor } from '../content/biomes.ts'
import { overlapsWater, protectedGround } from '../fort.ts'
import { cellAt, distanceToSegmentSquared, moatObstruction, tile, type Ground, type Plot, type Terrain } from '../terrain.ts'
import { producerDoor, siteSpec, towerSpec, type Level, type Point } from '../world.ts'
import { postRadius } from './recruits.ts'
import { segmentDepth, segmentIndex, type Segment } from './world-grid.ts'
import type { WorldBattle } from './world-settlements.ts'

const bedRadius = 28
const pitch = bedRadius + 2
type Lands = Level & { terrain: Terrain }

function lowlandBed(level: Lands, x: number, y: number, lowland: Ground) {
  const left = cellAt(level, x - bedRadius - 2, y - bedRadius - 4)
  const right = cellAt(level, x + bedRadius + 2, y - bedRadius - 4)
  const bottom = cellAt(level, x - bedRadius - 2, y + bedRadius + 4)
  for (let row = left; row <= bottom; row += level.width / tile) {
    for (let k = row; k <= row + right - left; k++) if (level.terrain.cells[k] !== lowland) return false
  }
  return true
}

function clearance(center: Point, radius: number, segments: readonly Segment[]) {
  const local = segments.filter(s => distanceToSegmentSquared(center, s.a, s.b) < (radius + s.radius + 8) ** 2)
  const near = segmentIndex(local, bedRadius + 6, 2 * pitch)
  return (x: number, y: number) => -segmentDepth(x, y, near(x, y))
}

export function yardPlots(level: Lands, world: WorldBattle): Plot[] {
  const { buildings, towers, guards, terrain, fort, cityWall } = level
  const yards = towers.flatMap(tower => {
    const { yard, plot } = towerSpec(level.race, tower)
    return yard && plot ? [{ tower, radius: yard.radius }] : []
  })
  if (!yards.length) return []
  const { lowland } = biomeFor(level.biome).landscape
  const moat = fort && settlementMoat(fort, buildings[fort.keep], cityWall)
  const obstacles: Segment[] = [...buildings, ...towers].map((p, i) => ({ a: p, b: p, radius: siteSpec(level, i).radius + 8 }))
  for (const home of guards) {
    const size = postRadius(home.creature)
    const door = home.reserveFor === undefined ? home : producerDoor(level, home.reserveFor, size)
    obstacles.push({ a: door, b: home, radius: size + 8 })
  }
  const roads = [...world.roads, ...world.paths]
  const plots: Plot[] = []
  for (const { tower, radius } of yards) {
    const cx = Math.round(tower.x), cy = Math.round(tower.y)
    const center = { x: world.origin.x + cx, y: world.origin.y + cy }
    const roadGap = clearance(center, radius, roads)
    const siteGap = clearance(tower, radius, obstacles)
    // The staggered grid guarantees spacing within a yard. Only other yards can overlap.
    const otherBeds = plots.slice()
    const reach = radius - bedRadius
    const rows = Math.floor(reach / pitch)
    for (let j = -rows; j <= rows; j++) {
      // Offset alternate rows so the mill sits between beds, with a clear entrance.
      for (let i = -rows + ((rows + j + 1) & 1); i <= rows; i += 2) {
        if ((i * i + j * j) * pitch ** 2 > reach ** 2) continue
        const x = cx + i * pitch, y = cy + j * pitch
        if (Math.abs(x) + bedRadius + tile > level.width / 2 || Math.abs(y) + bedRadius + tile > level.height / 2
          || roadGap(x + world.origin.x, y + world.origin.y) < bedRadius + 6 || siteGap(x, y) < bedRadius) continue
        if (cityWall) {
          const wall = cityClearance(cityWall, x, y)
          if (wall < bedRadius + 6 && wall > -cityGeometry.thickness - bedRadius - 6) continue
          if (wardClearance(cityWall, x, y) < bedRadius + 6) continue
        }
        if (protectedGround(level, x, y, bedRadius + 6) || (moat && overlapsWater(moat, x, y, bedRadius + 6))
          || (terrain.moats && moatObstruction(terrain.moats, x, y, x, y, bedRadius + 6))) continue
        if (otherBeds.some(p => Math.abs(x - p.x) + Math.abs(y - p.y) < 2 * pitch)) continue
        if (!lowlandBed(level, x, y, lowland)) continue
        plots.push({ x, y, width: 2 * bedRadius, height: 2 * bedRadius + 8 })
      }
    }
  }
  return plots
}
