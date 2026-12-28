import { recruitAt } from '../content/buildings.ts'
import { settlementUnit } from '../content/creatures.ts'
import { unitFor } from '../content/units.ts'
import { crossesWall, crossesWater, moatGeometry, overlapsWater, protectedGround } from '../fort.ts'
import { distanceToSegmentSquared, pathWidth } from '../terrain.ts'
import { radius, recruitDoor, siteSpec, type GuardHome, type Level, type Point, type Tower } from '../world.ts'

export function postRadius(creature: GuardHome['creature']): number {
  if (!('id' in creature)) return creature.body.radius
  const { id } = creature
  return Math.max(unitFor('humans', id).body.radius, unitFor('demons', id).body.radius)
}

export function recruitPost(level: Level, tower: Tower, reserveFor: number): GuardHome | undefined {
  const id = recruitAt(tower.kind, level.number)
  if (id === undefined) return
  const creature = settlementUnit(level.race, id)
  const size = postRadius(creature)
  const door = recruitDoor(tower, size)
  const apron = Math.max(size, pathWidth + 2)
  // Either faction can occupy a seed. Smaller recruits emerge closer to the tower.
  const exits = (['humans', 'demons'] as const).map(race => {
    const size = unitFor(race, id).body.radius
    return { point: recruitDoor(tower, size), size }
  })
  const { buildings, towers, fort, guards } = level
  const sites = [...buildings, ...towers]
  const moat = fort && moatGeometry(fort, buildings[fort.keep])
  const clear = ({ x, y }: Point) =>
    Math.abs(x) < level.width / 2 - size - 2 * radius && Math.abs(y) < level.height / 2 - size - 2 * radius
    && !protectedGround(level, x, y, size)
    && !sites.some((site, i) => site !== tower && Math.hypot(site.x - x, site.y - y) < siteSpec(level, i).radius + size + 8)
    && !guards.some(g => Math.hypot(g.x - x, g.y - y) < postRadius(g.creature) + size + 8)
  if (!exits.every(({ point }) => clear(point))) return
  for (const [dx, dy] of [[0, 30], [-26, 22], [26, 22], [0, 18]]) {
    const home = { x: door.x + dx, y: door.y + dy }
    if (clear(home) && !protectedGround(level, home.x, home.y, apron)
      && !(moat && overlapsWater(moat, home.x, home.y, apron))
      && exits.every(({ point, size }) => !fort?.walls.some(w => crossesWall(w, point, home, size))
        && !(moat && crossesWater(moat, point.x, point.y, home.x, home.y, size)))
      && exits.every(({ point }) =>
        !sites.some((p, i) => p !== tower && distanceToSegmentSquared(p, point, home) < (siteSpec(level, i).radius + size + 8) ** 2)
        && !guards.some(g => distanceToSegmentSquared(g, point, home) < (postRadius(g.creature) + size + 8) ** 2))) {
      return { ...home, creature, reserveFor }
    }
  }
}
