import { bolt } from '../content/battle-rules.ts'
import type { Garrison } from '../content/buildings.ts'
import type { BattleInput } from './battle-input.ts'
import { radius } from '../world-core.ts'
import type { Bolt, Point } from '../world.ts'
import type { createGrid } from './grid.ts'

type Post = Point & { target: number, garrison: Garrison, height: number, alive: () => boolean, manor: boolean, ready: number, suppressedUntil: number }

export function createArchery(
  level: BattleInput, hp: readonly number[], wallHp: readonly number[], grid: ReturnType<typeof createGrid>,
  leadDistance: (offset: number, flightTicks: number) => number, elevationOf: (offset: number) => number,
  reprisal: (site: number, tick: number) => boolean,
) {
  const posts: Post[] = []
  const bolts: Bolt[] = []
  function man(target: number, point: Point, garrison: Garrison | undefined, height: number, alive: () => boolean, manor: boolean) {
    if (!garrison) return
    // Stagger the first volleys so neighbors keep up a steady fire.
    posts.push({ target, x: point.x, y: point.y, garrison, height, alive, manor, ready: 1 + posts.length * 11 % garrison.reloadTicks, suppressedUntil: 0 })
  }
  for (const [i, building] of [...level.buildings, ...level.towers].entries()) {
    const { height, garrison, tactic } = level.sites[i]
    man(i, building, garrison, height, () => hp[i] > 0, tactic === 'volley')
  }
  if (level.fort && level.rampart) {
    const { fort, rampart: { height, garrison } } = level
    for (const [i, wall] of fort.walls.entries()) man(hp.length + level.guards.length + i, wall, garrison, height, () => wallHp[i] > 0, false)
  }

  function advance(tick: number, units: Float32Array, hurt: (i: number, x: number, y: number) => void): void {
    let landed = 0
    while (landed < bolts.length && bolts[landed].impact <= tick) {
      const { x, y, toX, toY, elevation } = bolts[landed++]
      let victim = -1, nearest = Infinity
      for (const i of grid.within(units, toX, toY, bolt.hitRadius - radius, 'body')) {
        if (grid.inAir(i) !== !!elevation) continue
        const distance = (units[i] - toX) ** 2 + (units[i + 1] - toY) ** 2
        if (distance < nearest) {
          victim = i
          nearest = distance
        }
      }
      if (victim >= 0) hurt(victim, x, y)
    }
    if (landed) bolts.splice(0, landed)

    for (const [n, post] of posts.entries()) {
      if (tick < post.suppressedUntil || !post.alive()) continue
      const responding = post.manor && reprisal(post.target, tick)
      if (tick < post.ready && !responding) continue
      const { x, y, height, garrison: { shots, reloadTicks, range } } = post
      const targets = grid.within(units, x, y, range)
      if (!targets.length) {
        post.ready = tick + 4
        continue
      }
      const volley = Math.min(responding ? 2 * shots : shots, targets.length)
      // Spread the volley over the crowd, starting from a different soldier each time.
      const offset = (tick * 7 + n * 13) % targets.length
      for (let shot = 0; shot < volley; shot++) {
        const i = targets[(offset + Math.floor(shot * targets.length / volley)) % targets.length]
        const running = units[i + 4] === -1 && units[i + 3] >= 0
        const lead = running ? leadDistance(i, bolt.flightTicks) : 0
        const elevation = elevationOf(i)
        bolts.push({
          x, y, height, impact: tick + bolt.flightTicks,
          toX: units[i] + lead * Math.cos(units[i + 2]), toY: units[i + 1] + lead * Math.sin(units[i + 2]),
          ...(elevation ? { elevation } : {}),
        })
      }
      post.ready = tick + reloadTicks
    }
  }
  function suppress(target: number, until: number): boolean {
    const post = posts.find(post => post.target === target)
    if (!post || post.suppressedUntil >= until) return false
    post.suppressedUntil = until
    return true
  }
  return { advance, bolts, suppress }
}
