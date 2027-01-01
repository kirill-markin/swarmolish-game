import type { BattleUnit } from '../content/creatures.ts'
import { bolt } from '../content/battle-rules.ts'
import type { Garrison } from '../content/buildings.ts'
import type { Barriers } from './enclosures.ts'
import type { BattleInput } from './battle-input.ts'
import { radius } from '../world-core.ts'
import type { Bolt, Point } from '../world.ts'
import type { createGrid } from './grid.ts'
import type { TowerMagic } from './site-tactics.ts'
import type { BorderDefense } from './border-defense.ts'
import { wallBase } from './powers.ts'

type Post = Point & {
  target: number, garrison: Garrison, height: number, alive: () => boolean, ready: number, suppressedUntil: number
  beam: boolean, lock: number, intensity: number
}

const noTroops: readonly number[] = []

export function createArchery(
  level: BattleInput, hp: readonly number[], barriers: Barriers, grid: ReturnType<typeof createGrid>,
  movement: {
    specAt: (i: number) => BattleUnit, handle: (i: number) => number, track: (i: number) => number,
    pace: (x: number, y: number) => number, movementTicks: (handle: number, tick: number, ticks: number) => number,
    elevationOf: (offset: number) => number, offset: (handle: number) => number | undefined,
  },
  towerMagic: TowerMagic, beam: (site: number, tick: number, point: Point, intensity: number) => void, border: BorderDefense,
) {
  const posts: Post[] = []
  const bolts: Bolt[] = []
  function man(target: number, point: Point, garrison: Garrison | undefined, height: number, alive: () => boolean) {
    if (!garrison) return
    // Stagger the first volleys so neighbors keep up a steady fire.
    posts.push({ target, x: point.x, y: point.y, garrison, height, alive, beam: level.sites[target]?.tactic === 'beam',
      ready: 1 + posts.length * 11 % garrison.reloadTicks, suppressedUntil: 0, lock: 0, intensity: 0 })
  }
  for (const [i, building] of [...level.buildings, ...level.towers].entries()) {
    const { height, garrison } = level.sites[i]
    man(i, building, garrison, height, () => hp[i] > 0)
  }
  for (const [i, wall] of barriers.sections.entries()) {
    if (!wall.post) continue
    const garrison = wall.ring === 'city' ? level.cityWall?.garrison : level.rampart?.garrison
    man(wallBase + i, wall, garrison, level.rampart?.height ?? 24, () => barriers.solid(i))
  }

  function leadDistance(units: Float32Array, i: number, tick: number) {
    const spec = movement.specAt(i)
    const speed = level.legacyBrush && (spec.id === level.legacyBrush.infantry || spec.id === level.legacyBrush.archer)
      ? level.legacyInfantry.speed : spec.body.speed
    const handle = movement.handle(i)
    const terrainPace = spec.movement.kind === 'flight' ? 1 : movement.pace(units[i], units[i + 1])
    return speed * terrainPace * (handle ? movement.movementTicks(handle, tick, bolt.flightTicks) : bolt.flightTicks)
  }

  function advance(tick: number, units: Float32Array, hurt: (i: number, x: number, y: number) => void,
    sear: (i: number, amount: number) => void): void {
    const magic = towerMagic()
    let count = 0
    for (const shot of bolts) {
      const { x, y, toX, toY, elevation, impact } = shot
      const t = 1 - (impact - tick) / bolt.flightTicks
      if (magic?.frozen({ x: x + t * (toX - x), y: y + t * (toY - y) })) {
        bolts[count++] = { ...shot, impact: impact + 1 }
        continue
      }
      if (impact > tick) {
        bolts[count++] = shot
        continue
      }
      if (magic?.intercept(shot, { x: toX, y: toY })) continue
      let victim = -1, nearest = Infinity
      for (const i of level.town ? noTroops : grid.within(units, toX, toY, bolt.hitRadius - radius, 'body')) {
        if (grid.inAir(i) !== !!elevation) continue
        const distance = (units[i] - toX) ** 2 + (units[i + 1] - toY) ** 2
        if (distance < nearest) {
          victim = i
          nearest = distance
        }
      }
      if (victim >= 0) hurt(victim, x, y)
      else if (border.active) border.nearest(toX, toY, bolt.hitRadius, !!elevation)?.hit(shot)
    }
    bolts.length = count

    for (const [n, post] of posts.entries()) {
      if (!post.alive() || tick < post.suppressedUntil) continue
      if (magic?.frozen(post)) {
        post.ready++
        continue
      }
      if (tick < post.ready) continue
      const { x, y, height, garrison: { shots, reloadTicks, range } } = post
      if (post.beam) {
        let i = movement.offset(post.lock)
        if (i === undefined || (units[i] - x) ** 2 + (units[i + 1] - y) ** 2 > range ** 2) {
          post.intensity = post.lock = 0
          i = undefined
          let nearest = Infinity
          for (const target of level.town ? noTroops : grid.within(units, x, y, range)) {
            const distance = (units[target] - x) ** 2 + (units[target + 1] - y) ** 2
            if (distance < nearest) {
              nearest = distance
              i = target
            }
          }
          if (i === undefined) {
            const guard = border.active && border.nearest(x, y, range)
            if (guard) {
              post.ready = tick + 5
              beam(post.target, tick, { x: guard.x, y: guard.y }, 1)
              guard.hit(post, 4)
              continue
            }
            post.ready = tick + 4
            continue
          }
          post.lock = movement.track(i)
        }
        const goal = { x: units[i], y: units[i + 1] }
        post.ready = tick + 5
        post.intensity = Math.min(5, post.intensity + 1)
        beam(post.target, tick, goal, post.intensity)
        sear(i, 4 * post.intensity)
        continue
      }
      const targets = level.town ? noTroops : grid.within(units, x, y, range)
      if (!targets.length) {
        const guard = border.active && border.nearest(x, y, range)
        if (guard) {
          bolts.push({ x, y, height, impact: tick + bolt.flightTicks, toX: guard.x, toY: guard.y, elevation: guard.elevation })
          post.ready = tick + reloadTicks
          continue
        }
        post.ready = tick + 4
        continue
      }
      const volley = Math.min(shots, targets.length)
      // Spread the volley over the crowd, starting from a different soldier each time.
      const offset = (tick * 7 + n * 13) % targets.length
      for (let shot = 0; shot < volley; shot++) {
        const i = targets[(offset + Math.floor(shot * targets.length / volley)) % targets.length]
        const running = units[i + 4] === -1 && units[i + 3] >= 0
        const lead = running ? leadDistance(units, i, tick) : 0
        const elevation = movement.elevationOf(i)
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
    post.lock = post.intensity = 0
    post.suppressedUntil = until
    return true
  }
  function save() {
    const timers = new Float64Array(posts.length * 4)
    for (const [i, post] of posts.entries()) timers.set([post.ready, post.suppressedUntil, post.lock, post.intensity], 4 * i)
    return { timers, bolts: bolts.slice() }
  }
  function restore(saved: ReturnType<typeof save>) {
    if (saved.timers.length !== posts.length * 4) throw new RangeError('Saved archery posts do not match this settlement.')
    for (const [i, post] of posts.entries()) {
      post.ready = saved.timers[4 * i]
      post.suppressedUntil = saved.timers[4 * i + 1]
      post.lock = saved.timers[4 * i + 2]
      post.intensity = saved.timers[4 * i + 3]
    }
    for (const shot of saved.bolts) bolts.push(shot)
  }
  return { advance, bolts, suppress, save, restore }
}
