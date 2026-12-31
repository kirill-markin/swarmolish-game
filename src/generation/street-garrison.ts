import { settlementMoat } from '../city-moat.ts'
import { cityClearance, citySections, crossesCityWall, insideCity, outwork } from '../city-wall.ts'
import { settlementUnit } from '../content/creatures.ts'
import { unit, unitCatalogs } from '../content/units.ts'
import { crossesWater, protectedGround } from '../fort.ts'
import { idleRadius } from '../simulation/idle.ts'
import { distanceToSegmentSquared, obstruction, type Street } from '../terrain.ts'
import { producerDoor, producerSite, siteFootprint, siteSpec, towerSpec, type GuardHome, type Level, type Point } from '../world.ts'
import { roadBetween } from './battle-roads.ts'
import { mix } from './campaign-base.ts'
import { hasSupportTarget } from './outskirts.ts'
import { postRadius } from './recruits.ts'
import { squareKind } from './settlement-squares.ts'
import { streetPatrol } from './street-patrol.ts'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function along(a: Point, b: Point, length: number, flank: number): Point {
  const scale = 1 / distance(a, b)
  const dx = (b.x - a.x) * scale, dy = (b.y - a.y) * scale
  return { x: a.x + dx * length - dy * flank, y: a.y + dy * length + dx * flank }
}

export function streetGarrison(level: Level, streets: readonly Street[]): readonly GuardHome[] {
  const { race, buildings, towers, fort, cityWall } = level
  const guards = [...level.guards]
  const map = { ...level, guards }
  const walls = cityWall ? citySections(cityWall) : []
  const moat = fort && settlementMoat(fort, buildings[fort.keep], level.cityWall)
  const gates = cityWall?.bastion ? walls.filter(w => w.gate && !(w.zones & outwork)) : cityWall?.gates.map(index => walls[index])
  const post = cityWall?.outwork
  const sanctum = cityWall?.bastion ? streets.find(s => squareKind(s) === 'sanctum') : undefined
  const inPost = (p: Point) => !!post && insideCity(post, p.x, p.y, 0)
  const strongpoints = cityWall?.bastion && fort && gates ? [fort.gate, ...gates] : []
  const sites = [...buildings, ...towers].map((p, i) => ({ p, size: siteFootprint(p, siteSpec(level, i)).radius }))
  const sources = towers.flatMap(tower => {
    const spec = towerSpec(race, tower)
    return spec.support && spec.support.kind !== 'repair' ? [{ tower, spec }] : []
  })
  const producers = guards.flatMap(home => {
    if (home.reserveFor === undefined) return []
    const tower = producerSite(level, home.reserveFor)
    const size = postRadius(home.creature)
    const door = producerDoor(level, home.reserveFor, home.creature.body.radius)
    return [{ tower, size, path: roadBetween(door, home, 0) }]
  })
  const infantry = settlementUnit(race, unitCatalogs[race].opening.frontline)
  const standing = guards.filter(g => g.reserveFor === undefined).length
  const points = streets.flatMap(({ a, b }) => {
    const length = distance(a, b), steps = Math.ceil(length / 10)
    return Array.from({ length: steps }, (_, i) => along(a, b, length * i / steps, 0))
  })

  // Count every threshold as closed. Samples at most four units apart cover the
  // swept footprint with two units of extra clearance, including the keep gate.
  function passable(a: Point, b: Point, size: number, moving?: GuardHome) {
    if (guards.some(g => g !== moving && distanceToSegmentSquared(g, a, b) < (postRadius(g.creature) + size + idleRadius + 2) ** 2)) return false
    if (sites.some(({ p, size: r }) => distanceToSegmentSquared(p, a, b) < (r + size + 3) ** 2)) return false
    if (producers.some(({ path, size: r }) => path.some(p => distanceToSegmentSquared(p, a, b) < (r + size + idleRadius + 2) ** 2))) return false
    if (crossesCityWall(walls, a, b, size + 2) || (moat && crossesWater(moat, a.x, a.y, b.x, b.y, size + 2))) return false
    return (a === b ? [a] : roadBetween(a, b, 0)).every(p =>
      (!sanctum || distanceToSegmentSquared(p, sanctum.a, sanctum.b) >= (sanctum.radius + size) ** 2)
      && !obstruction(level, p.x, p.y, size + 2)
      && !protectedGround(level, p.x, p.y, size + 2))
  }

  function clear(a: Point, b: Point, size: number, moving?: GuardHome) {
    if (cityWall && (cityClearance(cityWall, a.x, a.y) < size || cityClearance(cityWall, b.x, b.y) < size)) return false
    return passable(a, b, size, moving)
  }

  function supported() {
    return sources.every(({ tower, spec }) => hasSupportTarget(map, tower, spec))
  }

  // The original posts determined the occupied lots. Move only the defenders,
  // keeping each support building useful and each reserve at its saved index.
  const production = producers.map(p => p.tower).filter(t => !inPost(t))
  const posts = [...walls.filter(w => w.post && !(w.zones & outwork)),
    ...towers.filter(t => !inPost(t) && towerSpec(race, t).countsAs === 'watchtower')]
  const spacing = cityWall?.bastion ? Math.max(1, Math.floor(posts.length / Math.ceil(standing / 3))) : 1
  let archer = 0, escort = 0, champion = 0
  for (const [i, home] of guards.entries()) {
    const { creature } = home
    if (home.reserveFor !== undefined || home.patrol) continue
    const ranged = creature.powers.some(p => p.shape === 'arrow')
    const elite = creature.id === unit.legendary || creature.id === unitCatalogs[race].guards[2]
    const target = elite ? strongpoints[champion++] ?? fort?.gate ?? buildings[0]
      : ranged ? posts[archer++ * spacing] ?? buildings[0]
      : production[escort++] ?? buildings[0]
    // On a clipped corner the nearest street may be a whole block away.
    // Give archers positions on the wall walk, testing the same clearances.
    const walk = ranged && 'post' in target ? [32, 54].flatMap(radius => Array.from({ length: 12 }, (_, j) => ({
      x: target.x + radius * Math.cos(j * Math.PI / 6), y: target.y + radius * Math.sin(j * Math.PI / 6),
    }))) : []
    const candidates = [...walk, ...points].filter(p => distance(p, target) < (ranged ? 2 : 1) * creature.behavior.aggro
      && !gates?.some(gate => distance(p, gate) < 70))
      .sort((a, b) => distance(a, target) - distance(b, target))
    for (const p of candidates) {
      if (!clear(p, p, postRadius(creature), home)) continue
      guards[i] = { ...home, ...p }
      if (supported()) break
      guards[i] = home
    }
  }

  const assigned: (Point & { size: number, owner?: GuardHome })[] = []
  function station(candidates: Point[]) {
    for (const id of [unit.fast, unit.archer, unit.infantry, unit.infantry]) {
      const creature = settlementUnit(race, id)
      const size = postRadius(creature)
      const p = candidates.find(p => assigned.every(q => distance(p, q) >= size + q.size + 8) && passable(p, p, size))
      if (p) guards.push({ ...p, creature })
    }
  }
  if (cityWall?.winding) {
    for (const tower of towers) {
      if (!towerSpec(race, tower).bombard || inPost(tower) || cityClearance(cityWall, tower.x, tower.y) > -100) continue
      station(points.filter(p => distance(p, tower) < 100).sort((a, b) => distance(a, tower) - distance(b, tower)))
    }
  }

  // The number of heavy posts follows the difficulty director. Keep the
  // opening wave at its original strength, then field pairs on both flanks.
  const entrances = gates ? gates.map(gate => {
    const entry = streets.find(({ b }) => b.x === gate.x && b.y === gate.y)
    if (!entry) throw new RangeError(`Missing street at gate ${gate.index} in district ${level.seed}`)
    return entry
  }) : streets.filter(s => s.kind === 'secondary' && distance(s.a, s.b) >= 128)
  let squads = level.number < 7 ? 0 : cityWall ? Math.ceil(standing / 2) : Math.floor(standing / 3)
  for (const { a, b, radius } of entrances) {
    if (!squads) break
    const pair = [-1, 1].flatMap(side => {
      for (const offset of [radius + 8, radius + 16]) {
        for (const depth of [28, 20, 36, 44, 52, 60, 68]) {
          const p = along(b, a, depth, side * offset)
          if (clear(p, p, postRadius(infantry))) return [p]
        }
      }
      return []
    })
    if (pair.length < 2) continue
    guards.push(...pair.map(p => ({ ...p, creature: infantry })))
    squads--
  }

  const routes = streets.flatMap(s => [s, { ...s, a: s.b, b: s.a }])
  const lanes: { index: number, lane: Street, end: Point }[] = []
  if (post) {
    // Keep a patrol lane through the drill yard before lining its flanks.
    const size = postRadius(infantry)
    const local = routes.filter(r => inPost(r.a)).sort((u, v) => distance(v.a, v.b) - distance(u.a, u.b))
    for (const { a, b } of local) {
      const reach = Math.min(distance(a, b), infantry.behavior.leash - 8)
      for (let d = reach; d >= 24; d -= 12) {
        const end = along(a, b, d, 0)
        if (!passable(a, end, size)) continue
        guards.push({ ...a, creature: infantry, patrol: [a, end] })
        for (const p of roadBetween(a, end, 0)) assigned.push({ ...p, size })
        break
      }
      if (assigned.length) break
    }
    const ranks = local.flatMap(({ a, b }) => {
      const length = distance(a, b)
      const count = Math.ceil(length / 16)
      return Array.from({ length: count }, (_, i) => [-26, 26, -48, 48, 0].map(side =>
        along(a, b, length * i / count, side))).flat()
    }).filter(inPost).sort((a, b) => distance(a, post.center) - distance(b, post.center))
    station(ranks)
  }
  const free = (a: Point, b: Point, size: number, home?: GuardHome) => clear(a, b, size, home)
    && assigned.every(p => (home && p.owner === home) || distanceToSegmentSquared(p, a, b) >= (p.size + size + 8) ** 2)
  const patrols = cityWall?.bastion ? standing : Math.min(2, Math.floor(standing / 2))
  for (let i = 0; i < patrols; i++) {
    const target = strongpoints[i] ?? production[i - strongpoints.length] ?? buildings[0]
    const index = level.number < 7 ? guards.findIndex(g => g.reserveFor === undefined
      && g.creature.id === unitCatalogs[race].guards[1] && !g.patrol) : guards.length
    if (index < 0) break
    const home = guards[index]
    const creature = home?.creature ?? (cityWall?.bastion && i % 2 === 0 ? settlementUnit(race, unit.fast) : infantry)
    const size = postRadius(creature)
    const candidates = routes.filter(({ a, b }) => distance(a, b) >= 32)
      .sort((u, v) => distance(u.a, target) - distance(v.a, target))
    for (const lane of candidates) {
      const { a, b } = lane
      const end = along(a, b, Math.min(distance(a, b), creature.behavior.leash - 8), 0)
      if (!free(a, end, size, home)) continue
      const start = routes.filter(r => r.a.x === a.x && r.a.y === a.y && r.b !== b && distance(a, r.b) >= 16)
        .map(r => along(a, r.b, 16, 0)).find(p => distance(p, end) <= creature.behavior.leash - 2 && free(p, a, size, home)) ?? a
      guards[index] = { ...home, ...start, creature, patrol: [a, end] }
      if (home && !supported()) {
        guards[index] = home
        continue
      }
      lanes.push({ index, lane, end })
      for (const p of [...roadBetween(start, a, 0), ...roadBetween(a, end, 0)]) assigned.push({ ...p, size, owner: guards[index] })
      break
    }
  }
  // Form ranks down both edges of a parade square, leaving the center for patrols.
  if (cityWall?.bastion) {
    const size = postRadius(infantry)
    const gap = 2 * size + idleRadius + 4
    for (const s of streets) {
      if (squareKind(s) !== 'parade') continue
      const { a, b, radius } = s
      const count = Math.floor(distance(a, b) / gap)
      const margin = (distance(a, b) - (count - 1) * gap) / 2
      for (const side of [-1, 1]) {
        for (let rank = radius - size - 3; rank >= gap; rank -= gap) {
          for (let i = 0; i < count; i++) {
            const p = along(a, b, margin + i * gap, side * rank)
            if (free(p, p, size)) guards.push({ ...p, creature: infantry })
          }
        }
      }
    }
  }
  // Extend routes only after placement. Saved battles address guards by their original slot.
  for (const { index, lane, end } of lanes) {
    const home = guards[index]
    const size = postRadius(home.creature)
    const patrol = streetPatrol(lane, routes, end, size, mix(level.seed ^ index), (a, b) => free(a, b, size, home))
    guards[index] = { ...home, patrol }
    if (patrol.length === 2) continue
    for (const [i, a] of patrol.entries()) {
      const b = patrol[(i + 1) % patrol.length]
      if (patrol.some((p, j) => j < i && p === b && patrol[j + 1] === a)) continue
      for (const p of roadBetween(a, b, 0)) assigned.push({ ...p, size })
    }
  }
  return guards
}
