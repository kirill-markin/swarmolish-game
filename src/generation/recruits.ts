import { settlementMoat } from '../city-moat.ts'
import { recruitAt } from '../content/buildings.ts'
import { settlementUnit } from '../content/creatures.ts'
import { unitCatalogs } from '../content/units.ts'
import { crossesWall, crossesWater, fortGeometry, overlapsWater, protectedGround } from '../fort.ts'
import { distanceToSegmentSquared, pathWidth } from '../terrain.ts'
import { producerDoor, radius, recruitDoor, siteSpec, towerSpec, type GuardHome, type Level, type Point, type Tower } from '../world.ts'

function otherPostRadius(creature: GuardHome['creature']): number | undefined {
  if (!creature.post) return
  const otherRace = creature.race === 'humans' ? 'demons' : 'humans'
  return unitCatalogs[otherRace].posts[creature.post]?.body.radius
}

export function postRadius(creature: GuardHome['creature']): number {
  return Math.max(creature.body.radius, otherPostRadius(creature) ?? 0)
}

export function recruitPost(level: Level, tower: Tower, reserveFor: number,
  clearApproach?: (exit: Point, home: Point, size: number) => boolean): GuardHome | undefined {
  const id = recruitAt(towerSpec(level.race, tower), level.number, level.race)
  if (id === undefined) return
  const creature = settlementUnit(level.race, id)
  const size = postRadius(creature)
  const door = recruitDoor(level.race, tower, size)
  const apron = Math.max(size, pathWidth + 2)
  // Either faction can occupy a seed. Smaller recruits emerge closer to the tower.
  const other = otherPostRadius(creature)
  const radii = other === undefined ? [creature.body.radius] : [creature.body.radius, other]
  const exits = radii.map(size => ({ point: recruitDoor(level.race, tower, size), size }))
  const { buildings, towers, fort, guards } = level
  const sites = [...buildings, ...towers]
  const moat = fort && settlementMoat(fort, buildings[fort.keep], level.cityWall)
  const clear = ({ x, y }: Point) =>
    Math.abs(x) < level.width / 2 - size - 2 * radius && Math.abs(y) < level.height / 2 - size - 2 * radius
    && !protectedGround(level, x, y, size)
    && !sites.some((site, i) => site !== tower && Math.hypot(site.x - x, site.y - y) < siteSpec(level, i).radius + size + 8)
    && !guards.some(g => Math.hypot(g.x - x, g.y - y) < postRadius(g.creature) + size + 8)
  if (!exits.every(({ point }) => clear(point))) return
  for (const [dx, dy] of [[0, 30], [-26, 22], [26, 22], [0, 18]]) {
    // Reserve enough aisle for a recruit at its post to clear the next deployment.
    const scale = Math.max(1, (2 * size + 1) / Math.hypot(dx, dy))
    const home = { x: door.x + dx * scale, y: door.y + dy * scale }
    if (clear(home) && (!clearApproach || exits.every(({ point }) => clearApproach(point, home, size)))
      && !protectedGround(level, home.x, home.y, apron)
      && !(moat && overlapsWater(moat, home.x, home.y, apron))
      && exits.every(({ point, size }) => !fort?.walls.some(w => crossesWall(w, point, home, size, fortGeometry(fort)))
        && !(moat && crossesWater(moat, point.x, point.y, home.x, home.y, size)))
      && exits.every(({ point }) =>
        !sites.some((p, i) => p !== tower && distanceToSegmentSquared(p, point, home) < (siteSpec(level, i).radius + size + 8) ** 2)
        && !guards.some(g => distanceToSegmentSquared(g, point, home) < (postRadius(g.creature) + size + 8) ** 2))) {
      return { ...home, creature, reserveFor }
    }
  }
}

// A portal's exit and first post sit together in the keep yard, inside its own walls.
export function strongholdPost(level: Level, index: number) {
  const spec = siteSpec(level, index)
  if (!spec.recruit) return
  const id = recruitAt(spec, level.number, level.race)
  if (id === undefined) return
  const reserveFor = level.towers.length + index
  const creature = settlementUnit(level.race, id)
  const size = postRadius(creature)
  const door = producerDoor(level, reserveFor, size)
  const side = level.fort?.keep === index && level.fort.gate.x < door.x ? -1 : 1
  return { x: door.x + side * (2 * size + 4), y: door.y, creature, reserveFor }
}

export function strongholdReserves(level: Level & { reserveTicks: readonly number[] }): Level {
  const extra: GuardHome[] = []
  for (let i = 0; i < level.buildings.length; i++) {
    const post = strongholdPost(level, i)
    if (post) extra.push(post)
  }
  if (!extra.length) return level
  const reserveTicks = [...level.reserveTicks, ...level.buildings.map((_, i) => siteSpec(level, i).recruit?.ticks ?? 0)]
  return { ...level, guards: [...level.guards, ...extra], reserveTicks }
}
