import { bolt, type Garrison } from '../content/buildings.ts'
import { fortSpec, radius, siteSpec, type Bolt, type Level, type Point } from '../world.ts'
import type { createGrid } from './grid.ts'

type Post = Point & { garrison: Garrison, height: number, alive: () => boolean, ready: number }

export function createArchery(level: Level, hp: readonly number[], wallHp: readonly number[], grid: ReturnType<typeof createGrid>, speed: (i: number) => number) {
  const posts: Post[] = []
  const bolts: Bolt[] = []
  function man(point: Point, garrison: Garrison | undefined, height: number, alive: () => boolean) {
    if (!garrison) return
    // Stagger the first volleys so neighbors keep up a steady fire.
    posts.push({ x: point.x, y: point.y, garrison, height, alive, ready: 1 + posts.length * 11 % garrison.reloadTicks })
  }
  for (const [i, building] of [...level.buildings, ...level.towers].entries()) {
    const spec = siteSpec(level, i)
    const garrison = building.buildingId !== undefined && !('garrison' in building) ? spec.garrison : building.garrison
    man(building, garrison, spec.height, () => hp[i] > 0)
  }
  if (level.fort) {
    const { fort } = level
    const rampart = fortSpec(level.race, fort, 'rampart')
    fortSpec(level.race, fort, 'gate')
    const garrison = fort.buildingIds !== undefined && !('garrison' in fort) ? rampart.garrison : fort.garrison
    for (const [i, wall] of fort.walls.entries()) man(wall, garrison, rampart.height, () => wallHp[i] > 0)
  }

  function advance(tick: number, units: Float32Array, hurt: (i: number, damage: number) => void): void {
    let landed = 0
    while (landed < bolts.length && bolts[landed].impact <= tick) {
      const { toX, toY } = bolts[landed++]
      let victim = -1, nearest = Infinity
      for (const i of grid.within(units, toX, toY, bolt.hitRadius - radius, 'body')) {
        const distance = (units[i] - toX) ** 2 + (units[i + 1] - toY) ** 2
        if (distance < nearest) {
          victim = i
          nearest = distance
        }
      }
      if (victim >= 0) hurt(victim, bolt.damage)
    }
    if (landed) bolts.splice(0, landed)

    for (const [n, post] of posts.entries()) {
      if (tick < post.ready || !post.alive()) continue
      const { x, y, height, garrison: { shots, reloadTicks, range } } = post
      const targets = grid.within(units, x, y, range)
      if (!targets.length) {
        post.ready = tick + 4
        continue
      }
      const volley = Math.min(shots, targets.length)
      // Spread the volley over the crowd, starting from a different soldier each time.
      const offset = (tick * 7 + n * 13) % targets.length
      for (let shot = 0; shot < volley; shot++) {
        const i = targets[(offset + Math.floor(shot * targets.length / volley)) % targets.length]
        const running = units[i + 4] === -1 && units[i + 3] >= 0
        const lead = running ? speed(i) * bolt.flightTicks : 0
        bolts.push({
          x, y, height, impact: tick + bolt.flightTicks,
          toX: units[i] + lead * Math.cos(units[i + 2]), toY: units[i + 1] + lead * Math.sin(units[i + 2]),
        })
      }
      post.ready = tick + reloadTicks
    }
  }
  return { advance, bolts }
}
