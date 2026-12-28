import { guardStrike, keepOverhang, projection, radius, type GuardHome, type GuardSnapshot, type Level, type Point } from '../world.ts'
import type { createGrid } from './grid.ts'
import { outposts } from '../content/buildings.ts'
import { supportingTower } from './support.ts'

export const turns = [0, 0.45, -0.45, 0.9, -0.9, 1.3, -1.3, 1.47, -1.47].map(angle => [Math.cos(angle), Math.sin(angle)])

export const reserveTicks = 150
const arsenalRecoveryBonus = 10
type ClearOfEnemies = (x: number, y: number, size: number, self: GuardSnapshot) => boolean

function guardState({ x, y, creature, reserveFor }: GuardHome, spawnedAt: number) {
  const hp = reserveFor === undefined || spawnedAt > 0 ? creature.body.maxHp : 0
  return { x, y, hp, spawnedAt, facing: Math.PI / 2, runPhase: -1, attackTick: -1, idleTicks: 0 }
}

// Recruits step out in front of the building, then march to their post.
export function barracksDoor({ x, y }: Point, size: number): Point {
  return { x, y: y + outposts.barracks.radius + size + 1 }
}

export function createGuards(level: Level, hp: readonly number[], grid: ReturnType<typeof createGrid>, clearOfEnemies: ClearOfEnemies) {
  const guards = level.guards.map(home => guardState(home, 0))
  const reserves = new Map<number, number>()
  const ready = level.guards.map(() => reserveTicks)
  for (const [index, { reserveFor }] of level.guards.entries()) {
    if (reserveFor === undefined) continue
    if (level.towers[reserveFor]?.kind !== 'barracks' || reserves.has(reserveFor)) {
      throw new RangeError(`Guard ${index} needs a dedicated barracks at tower ${reserveFor}`)
    }
    reserves.set(reserveFor, index)
  }
  for (const [index, tower] of level.towers.entries()) {
    if (tower.kind === 'barracks' && !reserves.has(index)) throw new RangeError(`Barracks ${index} lacks a reserve guard`)
  }

  function deploy(tick: number, units: Float32Array) {
    for (const [tower, index] of reserves) {
      const g = guards[index]
      if (g.hp || tick < ready[index] || !hp[level.buildings.length + tower]) continue
      const home = level.guards[index]
      const size = home.creature.body.radius
      const door = barracksDoor(level.towers[tower], size)
      if (!clearOfEnemies(door.x, door.y, size, g) || grid.within(units, door.x, door.y, size + radius).length) continue
      // The horde holds a reference to this slot in its list of objectives.
      Object.assign(g, guardState(home, tick), door)
    }
  }

  function fallen(index: number, tick: number) {
    const g = guards[index]
    g.attackTick = g.runPhase = -1
    ready[index] = tick + reserveTicks
  }

  function training(tick: number): number[] {
    return guards.map((g, i) => {
      const { reserveFor } = level.guards[i]
      return g.hp || reserveFor === undefined || !hp[level.buildings.length + reserveFor] ? 0 : Math.max(1, ready[i] - tick)
    })
  }

  return { guards, deploy, fallen, training }
}

export function advanceGuards(
  level: Level, hp: readonly number[], guards: ReturnType<typeof guardState>[], units: Float32Array,
  grid: ReturnType<typeof createGrid>,
  clearOfEnemies: ClearOfEnemies,
  visible: (from: GuardSnapshot, x: number, y: number) => boolean,
  hurt: (i: number, damage: number) => void,
  pace: (x: number, y: number) => number,
): number {
  let slams = 0
  for (let k = 0; k < guards.length; k++) {
    const g = guards[k]
    if (!g.hp) continue
    const home = level.guards[k]
    const { body, behavior, appearance, attacks: [attack] } = home.creature
    if (g.attackTick >= 0) {
      g.attackTick++
      if (g.attackTick === attack.impactTick) {
        slams++
        // Removing from the tail first keeps every remaining offset valid after swaps.
        const center = guardStrike(g, attack)
        const victims = grid.within(units, center.x, center.y, attack.areaRadius)
        victims.sort((a, b) => b - a)
        for (const i of victims) {
          if (visible(g, units[i], units[i + 1])) hurt(i, attack.damage)
        }
      }
      // Only shorten the idle tail, preserving the windup, impact and shock ring.
      if (g.attackTick < attack.ticks - arsenalRecoveryBonus) continue
      if (g.attackTick < attack.ticks && supportingTower(level, hp, 'arsenal', g) < 0) continue
      g.attackTick = -1
    }

    let target = -1
    let best = Infinity
    for (const i of grid.within(units, home.x, home.y, behavior.aggro)) {
      const dx = units[i] - g.x
      const dy = units[i + 1] - g.y
      const squared = dx * dx + dy * dy
      if (squared < best && visible(g, units[i], units[i + 1])) {
        target = i
        best = squared
      }
    }
    const tx = (target < 0 ? home.x : units[target]) - g.x
    const ty = (target < 0 ? home.y : units[target + 1]) - g.y
    const distance = Math.hypot(tx, ty)
    const phase = g.runPhase
    g.runPhase = -1
    g.idleTicks++
    if (!distance) continue
    if (target >= 0 && distance <= body.radius + radius + attack.trigger) {
      g.facing = Math.atan2(ty, tx)
      g.idleTicks = 0
      g.attackTick = 0
      continue
    }

    const step = Math.min(body.speed * pace(g.x, g.y), distance)
    const dx = tx * (step / distance)
    const dy = ty * (step / distance)
    // Keep room for a surrounding rank and the sprite above its feet at any viewport size.
    const edge = body.radius + 2 * radius
    const top = Math.max(edge, (appearance.height + 16 - keepOverhang) / projection)
    for (const [cos, sin] of turns) {
      const x = g.x + dx * cos - dy * sin
      const y = g.y + dy * cos + dx * sin
      if (Math.abs(x) > level.width / 2 - edge || y < top - level.height / 2 || y > level.height / 2 - edge) continue
      // A recruit fresh from the barracks may start beyond its leash.
      const stray = Math.hypot(x - home.x, y - home.y)
      if (stray > behavior.leash && stray >= Math.hypot(g.x - home.x, g.y - home.y)) continue
      if (!clearOfEnemies(x, y, body.radius, g)) continue
      const contact = body.radius + radius
      if (grid.within(units, x, y, contact).length) continue
      g.facing = Math.atan2(y - g.y, x - g.x)
      g.idleTicks = 0
      g.runPhase = (Math.max(phase, 0) + step) % 12
      g.x = x
      g.y = y
      break
    }
  }
  return slams
}
