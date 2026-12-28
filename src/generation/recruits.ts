import { recruitAt } from '../content/buildings.ts'
import { settlementUnit } from '../content/creatures.ts'
import { unitFor } from '../content/units.ts'
import { crossesWater, moatGeometry, protectedGround } from '../fort.ts'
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
  const { buildings, towers, fort, guards } = level
  const sites = [...buildings, ...towers]
  const moat = fort && moatGeometry(fort, buildings[fort.keep])
  const clear = ({ x, y }: Point) =>
    Math.abs(x) < level.width / 2 - size - 2 * radius && Math.abs(y) < level.height / 2 - size - 2 * radius
    && !protectedGround(level, x, y, size)
    && !sites.some((site, i) => site !== tower && Math.hypot(site.x - x, site.y - y) < siteSpec(level, i).radius + size + 8)
    && !guards.some(g => Math.hypot(g.x - x, g.y - y) < postRadius(g.creature) + size + 8)
  if (!clear(door) || (moat && crossesWater(moat, door.x, door.y, door.x, door.y, size))) return
  for (const [dx, dy] of [[0, 30], [-26, 22], [26, 22], [0, 18]]) {
    const home = { x: door.x + dx, y: door.y + dy }
    if (clear(home) && !(moat && crossesWater(moat, door.x, door.y, home.x, home.y, size))) {
      return { ...home, creature, reserveFor }
    }
  }
}
