import { infantry, type Faction } from '../content/creatures.ts'
import {
  deathStride, deathTicks, isVictory, maxDeaths, radius, stride, towerRadius,
  type GameSnapshot, type GuardSnapshot, type Level, type Point,
} from '../world.ts'
import { createGrid } from './grid.ts'
import { advanceGuards, createGuards, turns } from './guards.ts'
import { createPerimeter } from './perimeter.ts'

const { body: { speed }, attacks: [attack] } = infantry

export function createHorde(level: Level, sessionId: number) {
  const { buildings } = level
  const hp = buildings.map(b => b.maxHp)
  const guards = createGuards(level)
  const objectives = [...buildings, ...guards]
  const sizes = [...buildings.map(() => towerRadius), ...level.guards.map(g => g.creature.body.radius)]
  const grid = createGrid()
  const perimeters = sizes.map(size => createPerimeter(size + radius + attack.trigger))
  const deaths = new Float64Array(maxDeaths * deathStride)
  let deathLength = 0
  let units = new Float32Array(256 * stride)
  let targets = new Uint8Array(units.length / stride)
  let health = new Float32Array(targets.length)
  let count = 0
  let tick = 0
  let hits = 0
  let casualties = 0
  let cleared = isVictory({ hp, guards })

  function enemyHp(k: number): number {
    return k < buildings.length ? hp[k] : guards[k - buildings.length].hp
  }

  function nearest(x: number, y: number): number {
    let keep = -1, guard = -1
    let keepDistance = Infinity, guardDistance = Infinity
    for (let k = 0; k < objectives.length; k++) {
      if (!enemyHp(k)) continue
      const dx = objectives[k].x - x
      const dy = objectives[k].y - y
      const squared = dx * dx + dy * dy
      if (k < buildings.length) {
        if (squared < keepDistance) {
          keepDistance = squared
          keep = k
        }
      } else if (squared < guardDistance) {
        guardDistance = squared
        guard = k
      }
    }
    // A keep between a soldier and a threat is itself a reachable target.
    if (keep < 0) return guard
    if (guardDistance > infantry.behavior.aggro ** 2) return keep
    if (guardDistance <= perimeters[guard].reach ** 2) return guard
    return keepDistance <= perimeters[keep].reach ** 2 ? keep : guard
  }

  function clearOfEnemies(x: number, y: number, size: number, self: GuardSnapshot | null): boolean {
    for (let k = 0; k < objectives.length; k++) {
      const enemy = objectives[k]
      if (self === enemy || !enemyHp(k)) continue
      const dx = enemy.x - x
      const dy = enemy.y - y
      const contact = size + sizes[k]
      if (dx * dx + dy * dy < contact * contact) return false
    }
    return true
  }

  function spawn(point: Point): void {
    if (cleared) return
    const x = Math.fround(point.x)
    const y = Math.fround(point.y)
    if (!grid.free(units, x, y, -1) || !clearOfEnemies(x, y, radius, null)) return
    const i = count * stride
    if (i === units.length) {
      const grown = new Float32Array(units.length * 2)
      grown.set(units)
      units = grown
      const next = new Uint8Array(units.length / stride)
      next.set(targets)
      targets = next
      const nextHealth = new Float32Array(next.length)
      nextHealth.set(health)
      health = nextHealth
    }
    grid.insert(units, i, x, y)
    health[count] = infantry.body.maxHp
    targets[count] = nearest(x, y)
    const target = objectives[targets[count]]
    units[i + 2] = Math.atan2(target.y - y, target.x - x)
    units[i + 3] = i % 12
    units[i + 4] = -1
    count++
  }

  function recordDeath(x: number, y: number, faction: Faction): void {
    if (deathLength === deaths.length) {
      deaths.copyWithin(0, deathStride)
      deathLength -= deathStride
    }
    deaths[deathLength] = x
    deaths[deathLength + 1] = y
    deaths[deathLength + 2] = faction
    deaths[deathLength + 3] = tick
    deathLength += deathStride
  }

  function hurt(i: number, damage: number): void {
    const index = i / stride
    health[index] -= damage
    if (health[index] > 0) return
    casualties++
    recordDeath(units[i], units[i + 1], infantry.faction)
    const last = --count * stride
    grid.compact(units, i, last)
    if (last !== i) {
      units.copyWithin(i, last, last + stride)
      targets[index] = targets[count]
      health[index] = health[count]
    }
    units.fill(0, last, last + stride)
  }

  function strike(k: number): void {
    hits++
    if (k < buildings.length) {
      hp[k] = Math.max(0, hp[k] - attack.damage)
    } else {
      const index = k - buildings.length
      const g = guards[index]
      g.hp = Math.max(0, g.hp - attack.damage)
      if (!g.hp) {
        g.attackTick = g.runPhase = -1
        recordDeath(g.x, g.y, level.guards[index].creature.faction)
      }
    }
    if (!enemyHp(k)) cleared = isVictory({ hp, guards })
  }

  function advance(): void {
    if (cleared) return
    tick++
    let expired = 0
    while (expired < deathLength && tick - deaths[expired + 3] >= deathTicks) expired += deathStride
    if (expired) {
      deaths.copyWithin(0, expired, deathLength)
      deathLength -= expired
    }
    advanceGuards(level, guards, units, grid, clearOfEnemies, hurt)
    for (let k = 0; k < objectives.length; k++) {
      if (enemyHp(k)) perimeters[k].update(grid, units, objectives[k].x, objectives[k].y)
    }
    for (let i = 0; i < count * stride; i += stride) {
      const x = units[i]
      const y = units[i + 1]
      const index = i / stride
      let target = targets[index]
      if (!enemyHp(target) || (units[i + 4] < 0 && (index + tick) % 4 === 0)) {
        target = targets[index] = nearest(x, y)
        units[i + 4] = -1
      }
      const tx = objectives[target].x - x
      const ty = objectives[target].y - y
      const distance = Math.sqrt(tx * tx + ty * ty)
      const perimeter = perimeters[target]
      if (distance <= perimeter.reach) {
        units[i + 2] = Math.atan2(ty, tx)
        const swing = units[i + 4] < 0 ? index % 6 : (units[i + 4] + 1) % attack.ticks
        units[i + 4] = swing
        if (swing === attack.impactTick) {
          strike(target)
          if (cleared) return
        }
        continue
      }
      units[i + 4] = -1
      const turn = perimeter.direction(tx, ty, distance)
      const dx = (turn ? ty * turn : tx) * speed / distance
      const dy = (turn ? -tx * turn : ty) * speed / distance
      const side = turn || (i % 2 ? 1 : -1)
      for (const [cos, sin] of turns) {
        const nx = Math.fround(x + dx * cos - dy * sin * side)
        const ny = Math.fround(y + dy * cos + dx * sin * side)
        if (!grid.free(units, nx, ny, i) || !clearOfEnemies(nx, ny, radius, null)) continue
        grid.move(units, i, nx, ny)
        units[i + 2] = Math.atan2(ny - y, nx - x)
        units[i + 3] = (units[i + 3] + speed) % 12
        break
      }
    }
  }

  function snapshot(buffer: ArrayBuffer | undefined): GameSnapshot {
    const storage = buffer?.byteLength === units.byteLength ? new Float32Array(buffer) : new Float32Array(units.length)
    // Copy the zeroed tail too, since the entire buffer travels between sessions.
    storage.set(units)
    return {
      sessionId, hp: hp.slice(), data: storage.subarray(0, count * stride), count, hits, tick,
      guards: guards.map(g => ({ ...g })), deaths: deaths.slice(0, deathLength), casualties, rosterRevision: casualties,
    }
  }
  return { spawn, advance, snapshot, get cleared() { return cleared } }
}
