import type { BattleUnit } from '../content/creatures.ts'
import { bolt, siteTactics } from '../content/battle-rules.ts'
import type { Garrison } from '../content/buildings.ts'
import type { Barriers } from './enclosures.ts'
import type { BattleInput } from './battle-input.ts'
import { radius } from '../world-core.ts'
import type { Bolt, Point } from '../world.ts'
import type { createGrid } from './grid.ts'

type Post = Point & { target: number, garrison: Garrison, height: number, alive: () => boolean, manor: boolean, ready: number, suppressedUntil: number }

export function createArchery(
  level: BattleInput, hp: readonly number[], barriers: Barriers, grid: ReturnType<typeof createGrid>,
  movement: {
    specAt: (i: number) => BattleUnit, handle: (i: number) => number, hasteEnd: () => number,
    pace: (x: number, y: number) => number, movementTicks: (handle: number, tick: number, ticks: number) => number,
    cinderTicks: (tick: number, x: number, y: number) => number,
  }, elevationOf: (offset: number) => number,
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
  for (const [i, wall] of barriers.sections.entries()) {
    if (!wall.post) continue
    const garrison = wall.ring === 'city' ? level.cityWall?.garrison : level.rampart?.garrison
    man(hp.length + level.guards.length + i, wall, garrison, level.rampart?.height ?? 24, () => barriers.solid(i), false)
  }

  function leadDistance(units: Float32Array, i: number, tick: number) {
    const { flightTicks } = bolt
    const spec = movement.specAt(i)
    const speed = !level.playerRace && (spec.id === level.troop.infantry || spec.id === level.troop.archer)
      ? level.legacyInfantry.speed : spec.body.speed
    const handle = movement.handle(i)
    const x = units[i], y = units[i + 1]
    const hasteTicks = Math.max(0, Math.min(flightTicks, movement.hasteEnd() - tick))
    function distance(ticks: number) {
      const moving = handle ? movement.movementTicks(handle, tick, ticks) : ticks
      const haste = Math.min(ticks, hasteTicks)
      const hasted = handle && haste ? movement.movementTicks(handle, tick, haste) : haste
      return moving + .5 * hasted
    }
    // Count movement from the launch tick up to the tick before impact.
    const cinderTicks = grid.inAir(i) ? 0 : Math.min(flightTicks, movement.cinderTicks(tick, x, y))
    const terrainPace = spec.movement.kind === 'flight' ? 1 : movement.pace(x, y)
    return speed * terrainPace * (distance(flightTicks) - (1 - siteTactics.cinderPace) * distance(cinderTicks))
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
        const lead = running ? leadDistance(units, i, tick) : 0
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
  function save() {
    const timers = new Float64Array(posts.length * 2)
    for (const [i, post] of posts.entries()) {
      timers[2 * i] = post.ready
      timers[2 * i + 1] = post.suppressedUntil
    }
    return { timers, bolts: bolts.slice() }
  }
  function restore(saved: ReturnType<typeof save>) {
    if (saved.timers.length !== posts.length * 2) throw new RangeError('Saved archery posts do not match this settlement.')
    for (const [i, post] of posts.entries()) {
      post.ready = saved.timers[2 * i]
      post.suppressedUntil = saved.timers[2 * i + 1]
    }
    for (const shot of saved.bolts) bolts.push(shot)
  }
  return { advance, bolts, suppress, save, restore }
}
