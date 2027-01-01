import { settlementMoat } from '../city-moat.ts'
import { wardClearance, cityClearance, cityGeometry, citySections, crossesCityWall } from '../city-wall.ts'
import { biomeFor } from '../content/biomes.ts'
import { crossesWall, crossesWater, fortGeometry, protectedGround } from '../fort.ts'
import { cellAt, distanceToSegmentSquared, obstruction, pathWidth, roadDistances, tile, trailWidth, type Plot, type Terrain } from '../terrain.ts'
import { keepOverhang, projection, radius, producerDoor, siteSpec, towerSpec, type GuardHome, type Level, type Point } from '../world.ts'
import { roadBetween } from './battle-roads.ts'
import { segmentDepth, segmentIndex } from './world-grid.ts'
import { postRadius } from './recruits.ts'
import { yardPlots } from './yard-plots.ts'
import { streetGarrison } from './street-garrison.ts'

type Lands = Level & { terrain: Terrain }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function plotRoads({ terrain, width, height }: Lands) {
  const { world } = terrain
  if (world) {
    const near = segmentIndex([...world.roads, ...world.paths], 4, 48)
    return (x: number, y: number) => {
      const px = x + world.origin.x, py = y + world.origin.y
      return segmentDepth(px, py, near(px, py)) >= -3
    }
  }
  const road = roadDistances(terrain.trail, width, height, trailWidth + 3)
  const path = roadDistances(terrain.paths ?? [], width, height, pathWidth + 3)
  return (x: number, y: number) => road(x, y) <= trailWidth + 3 || path(x, y) <= pathWidth + 3
}

export function productionPlots(level: Lands): Plot[] {
  const { buildings, towers, guards, fort, terrain } = level
  if (terrain.world && terrain.world.water.layout >= 9) return yardPlots(level, terrain.world)
  const plotsBySite = towers.flatMap((tower, i) => {
    const { plot, radius } = towerSpec(level.race, tower)
    return plot ? [{ tower, i, radius }] : []
  })
  if (!plotsBySite.length) return []
  const moat = fort && settlementMoat(fort, buildings[fort.keep], level.cityWall)
  const onRoad = plotRoads(level)
  const sites = [...buildings, ...towers]
  const doors = guards.flatMap(home => home.reserveFor === undefined ? []
    : roadBetween(producerDoor(level, home.reserveFor, postRadius(home.creature)), home, 0))
  const plots: Plot[] = []
  const { lowland } = biomeFor(level.biome).landscape

  function fits(plot: Plot): boolean {
    const { x, y, width, height } = plot
    const halfX = width / 2 + 2, halfY = height / 2 + 2
    if (Math.abs(x) + halfX > level.width / 2 - tile || Math.abs(y) + halfY > level.height / 2 - tile) return false
    if (level.cityWall) {
      const clearance = cityClearance(level.cityWall, x, y)
      const reach = Math.hypot(halfX, halfY) + radius
      if (wardClearance(level.cityWall, x, y) < reach) return false
      if (clearance < reach && clearance > -reach - cityGeometry.thickness) return false
    }
    const gap = (p: Point) => Math.hypot(Math.max(0, Math.abs(x - p.x) - halfX), Math.max(0, Math.abs(y - p.y) - halfY))
    if (sites.some((p, i) => gap(p) < siteSpec(level, i).radius + 7)) return false
    if (guards.some(g => gap(g) < postRadius(g.creature) + 8)) return false
    if (doors.some(p => gap(p) < 11)) return false
    if (plots.some(p => Math.abs(x - p.x) < halfX + p.width / 2 + 4 && Math.abs(y - p.y) < halfY + p.height / 2 + 4)) return false
    // Include both outer edges so a painted bed cannot overhang a tile or a trail.
    for (let dy = -halfY; dy <= halfY + 3; dy += 3) {
      for (let dx = -halfX; dx <= halfX + 3; dx += 3) {
        const px = x + Math.min(dx, halfX), py = y + Math.min(dy, halfY)
        if (terrain.cells[cellAt(level, px, py)] !== lowland || onRoad(px, py)
          || protectedGround(level, px, py, radius)) return false
        if (moat && crossesWater(moat, px, py, px, py, radius)) return false
      }
    }
    return true
  }

  // Give each producer a turn before filling the other sides of its yard.
  for (let pass = 0; pass < 4; pass++) {
    for (const { tower, i, radius } of plotsBySite) {
      if (plots.length === 64) return plots
      const phase = ((level.seed ^ Math.imul(i + 1, 0x9e3779b9)) >>> 0) % 16
      let bed: Plot | undefined
      for (const [width, height] of [[56, 42], [44, 34], [32, 26], [24, 20]]) {
        // A tight street corner may only have space for its first bed across the lane.
        const maxGap = terrain.streets && pass === 0 && width === 24 ? 73 : 43
        for (let gap = 13; gap <= maxGap; gap += 10) {
          for (let j = 0; j < 16 && !bed; j++) {
            const angle = (phase + pass * 5 + j) * Math.PI / 8
            const dx = Math.cos(angle), dy = Math.sin(angle)
            const offset = radius + gap + (Math.abs(dx) * width + Math.abs(dy) * height) / 2
            const plot = { x: Math.round(tower.x + dx * offset), y: Math.round(tower.y + dy * offset), width, height }
            if (fits(plot)) bed = plot
          }
          if (bed) break
        }
        if (bed) break
      }
      if (bed) plots.push(bed)
    }
  }
  return plots
}

export function assignPatrols(level: Lands, regiments: boolean): readonly GuardHome[] {
  const { buildings, towers, fort, terrain } = level
  const guards = level.guards
  const active = guards.filter(g => g.reserveFor === undefined)
  const limit = level.number < 5 ? 0 : Math.floor(active.length / 2)
  if (!limit) return guards
  if (terrain.streets) return streetGarrison(level, terrain.streets, regiments)
  const sections = level.cityWall ? citySections(level.cityWall) : []
  const moat = fort && settlementMoat(fort, buildings[fort.keep], level.cityWall)
  const sites = [...buildings, ...towers]
  const road = roadDistances([...terrain.trail, ...(terrain.paths ?? [])], level.width, level.height, trailWidth)
  const network = [...terrain.trail, ...(terrain.paths ?? [])].filter((_, i) => i % 3 === 0)
  const doors = guards.flatMap(home => home.reserveFor === undefined ? []
    : roadBetween(producerDoor(level, home.reserveFor, postRadius(home.creature)), home, 0))
  const assigned: Point[] = []
  let count = 0

  return guards.map((home, i) => {
    if (home.reserveFor !== undefined || (fort && i === 0) || count === limit) return home
    const size = postRadius(home.creature)
    const { appearance, behavior } = home.creature
    const edge = size + 2 * radius
    const top = Math.max(edge, (appearance.height + 16 - keepOverhang) / projection) - level.height / 2
    const clear = (a: Point, b: Point) => (!moat || !crossesWater(moat, a.x, a.y, b.x, b.y, size + 2))
      && !crossesCityWall(sections, a, b, size + 2)
      && !fort?.walls.some(w => crossesWall(w, a, b, size + 2, fortGeometry(fort)))
      && sites.every((site, k) => distanceToSegmentSquared(site, a, b) >= (siteSpec(level, k).radius + size + 2) ** 2)
      && roadBetween(a, b, 0).every(p => Math.abs(p.x) < level.width / 2 - edge && p.y >= top && p.y < level.height / 2 - edge
        && !obstruction(level, p.x, p.y, size + 2))
      && guards.every(g => g === home || distanceToSegmentSquared(g, a, b) >= (postRadius(g.creature) + size + 8) ** 2)
      && doors.every(p => distanceToSegmentSquared(p, a, b) >= (size + 12) ** 2)
      && assigned.every(p => distanceToSegmentSquared(p, a, b) >= (size + 16) ** 2)

    const local = network.filter(p => distance(home, p) >= 12 && distance(home, p) <= behavior.leash - 8)
      .sort((a, b) => distance(home, a) - distance(home, b))
    for (const near of local) {
      if (distance(home, near) > 46 || !clear(home, near)) continue
      const far = local.findLast(p => distance(near, p) >= 32 && distance(near, p) <= 68 && clear(near, p)
        && roadBetween(near, p, 0).every(q => road(q.x, q.y) <= pathWidth + 1))
      if (!far) continue
      assigned.push(...roadBetween(near, far, 0))
      count++
      return { ...home, patrol: [near, far] as const }
    }
    return home
  })
}
