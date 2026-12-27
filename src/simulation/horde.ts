import { bombard } from '../content/bombard.ts'
import { createBattery } from './bombard.ts'
import { baseRanks, trainArmy } from '../progression.ts'
import { infantry, troop, type Faction, type Troop } from '../content/creatures.ts'
import {
  deathStride, deathTicks, isVictory, maxDeaths, radius, stride, towerRadius,
  type Arrow, type GameSnapshot, type GuardSnapshot, type Level, type Point,
} from '../world.ts'
import { assaultSection, protectedGround, span, thickness } from '../fort.ts'
import { createSiege } from './siege.ts'
import { createGrid } from './grid.ts'
import { advanceGuards, createGuards, turns } from './guards.ts'
import { createPerimeter } from './perimeter.ts'

export function createHorde(level: Level, sessionId: number) {
  const { troops, block, siegeRange } = trainArmy(level.upgrades ?? baseRanks)
  const bow = troops[troop.archer].attacks[0]
  let shieldCharge = 0
  const { fort } = level
  const buildings = [...level.buildings, ...level.towers]
  const siege = fort && createSiege(fort, buildings[fort.keep])
  const wallHp = siege?.hp ?? []
  const hp = buildings.map(b => b.maxHp)
  const guards = createGuards(level)
  const objectives = [...buildings, ...guards]
  const sizes = [
    ...level.buildings.map(() => towerRadius),
    ...level.towers.map(() => bombard.radius),
    ...level.guards.map(g => g.creature.body.radius),
  ]
  const grid = createGrid()
  const battery = createBattery(level, grid)
  const perimeters = sizes.map(size => createPerimeter(size + radius + infantry.attacks[0].trigger))
  const deaths = new Float64Array(maxDeaths * deathStride)
  let deathLength = 0
  let units = new Float32Array(256 * stride)
  let targets = new Uint8Array(units.length / stride)
  let health = new Float32Array(targets.length)
  const arrows: Arrow[] = []
  let selected: Troop = troop.infantry
  let count = 0
  let tick = 0
  let hits = 0
  let casualties = 0
  let cleared = isVictory({ hp, guards })

  function enemyHp(k: number): number {
    if (k >= objectives.length) return wallHp[k - objectives.length]
    return k < buildings.length ? hp[k] : guards[k - buildings.length].hp
  }

  function visible(from: Point, x: number, y: number): boolean {
    return !siege || !hp[fort!.keep] || siege.visible(from, x, y)
  }

  function reach(kind: Troop, target: number): number {
    const structure = target < buildings.length || target >= objectives.length
    return kind === troop.archer && structure ? siegeRange : troops[kind].attacks[0].trigger
  }

  function nearest(x: number, y: number, kind: Troop): number {
    const { behavior } = troops[kind]
    let building = -1, guard = -1
    let buildingDistance = Infinity, guardDistance = Infinity
    for (let k = 0; k < objectives.length; k++) {
      if (!enemyHp(k)) continue
      const dx = objectives[k].x - x
      const dy = objectives[k].y - y
      const squared = dx * dx + dy * dy
      if (k < buildings.length) {
        if (squared < buildingDistance && (k === fort?.keep || visible(buildings[k], x, y))) {
          buildingDistance = squared
          building = k
        }
      } else if (squared < guardDistance && (building < 0 || squared <= behavior.aggro ** 2)
        && visible(guards[k - buildings.length], x, y)) {
        guardDistance = squared
        guard = k
      }
    }
    // A building between a soldier and a threat is itself a reachable target.
    if (building < 0) return guard
    if (guardDistance > behavior.aggro ** 2) return building
    if (guardDistance <= (sizes[guard] + radius + reach(kind, guard)) ** 2) return guard
    return buildingDistance <= (sizes[building] + radius + reach(kind, building)) ** 2 ? building : guard
  }

  function clearOfEnemies(x: number, y: number, size: number, self: GuardSnapshot | null): boolean {
    if (siege && hp[fort!.keep] && siege.blocked(x, y, size)) return false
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
    if (fort && hp[fort.keep] && protectedGround(level, x, y)) return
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
    units[i + 5] = selected
    health[count] = troops[selected].body.maxHp
    const section = fort && hp[fort.keep] ? assaultSection(fort, wallHp, x, y) : -1
    targets[count] = section < 0 ? nearest(x, y, selected) : objectives.length + section
    const target = section < 0 ? objectives[targets[count]] : fort!.walls[section]
    units[i + 2] = Math.atan2(target.y - y, target.x - x)
    units[i + 3] = (count * 5) % 12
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
    if (block && units[i + 5] === troop.infantry) {
      shieldCharge += block
      if (shieldCharge >= 100) {
        shieldCharge -= 100
        return
      }
    }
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

  function strike(k: number, damage: number): void {
    hits++
    if (k >= objectives.length) {
      siege!.damage(k - objectives.length, damage)
      return
    }
    if (k < buildings.length) {
      hp[k] = Math.max(0, hp[k] - damage)
      if (!hp[k] && k === fort?.keep) wallHp.fill(0)
    } else {
      const index = k - buildings.length
      const g = guards[index]
      g.hp = Math.max(0, g.hp - damage)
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
    advanceGuards(level, guards, units, grid, clearOfEnemies, visible, hurt)
    battery.advance(tick, hp, units, hurt)
    let landed = 0
    while (landed < arrows.length && arrows[landed].impact <= tick) {
      const { target } = arrows[landed++]
      if (enemyHp(target)) strike(target, bow.damage)
    }
    if (landed) arrows.splice(0, landed)
    if (cleared) return
    for (let k = 0; k < objectives.length; k++) {
      if (enemyHp(k)) perimeters[k].update(grid, units, objectives[k].x, objectives[k].y)
    }
    for (let i = 0; i < count * stride; i += stride) {
      const x = units[i]
      const y = units[i + 1]
      const index = i / stride
      const kind = units[i + 5] as Troop
      const { body: { speed }, attacks: [attack] } = troops[kind]
      let target = targets[index]
      if (!enemyHp(target) || (target < objectives.length && units[i + 4] < 0 && (index + tick) % 4 === 0)) {
        target = targets[index] = nearest(x, y, kind)
        units[i + 4] = -1
      }
      const wall = fort?.walls[target - objectives.length]
      const goal = wall ?? objectives[target]
      let tx = goal.x - x, ty = goal.y - y
      if (wall) {
        // Aim at the closest point on the face so a full rank can strike together.
        if (wall.vertical) ty -= Math.max(-span / 2, Math.min(span / 2, ty))
        else tx -= Math.max(-span / 2, Math.min(span / 2, tx))
      }
      let distance = Math.sqrt(tx * tx + ty * ty)
      const perimeter = perimeters[target]
      const size = wall ? thickness / 2 : sizes[target]
      if (distance <= size + radius + reach(kind, target) && (wall || attack.shape === 'single' || visible(goal, x, y))) {
        units[i + 2] = Math.atan2(ty, tx)
        const swing = units[i + 4] < 0 ? index % 6 : (units[i + 4] + 1) % attack.ticks
        units[i + 4] = swing
        if (attack.shape === 'arrow') {
          if (swing === attack.impactTick - attack.flightTicks) {
            const edge = 1 - size / distance
            arrows.push({ x, y, toX: x + tx * edge, toY: y + ty * edge, target, impact: tick + attack.flightTicks })
          }
        } else if (swing === attack.impactTick) {
          strike(target, attack.damage)
          if (cleared) return
        }
        continue
      }
      units[i + 4] = -1
      const turn = wall ? 0 : perimeter.direction(tx, ty, distance)
      if (target === fort?.keep) {
        const waypoint = siege!.approach(x, y)
        tx = waypoint.x - x
        ty = waypoint.y - y
        distance = Math.sqrt(tx * tx + ty * ty)
      }
      const dx = (turn ? ty * turn : tx) * speed / distance
      const dy = (turn ? -tx * turn : ty) * speed / distance
      const side = turn || (index % 2 ? 1 : -1)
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
      sessionId, hp: hp.slice(), wallHp: wallHp.slice(), data: storage.subarray(0, count * stride), count, hits, tick,
      shells: battery.shells.slice(), arrows: arrows.slice(),
      guards: guards.map(g => ({ ...g })), deaths: deaths.slice(0, deathLength), casualties, rosterRevision: casualties,
    }
  }

  function select(kind: Troop): void {
    selected = kind
  }

  return { spawn, select, advance, snapshot, get cleared() { return cleared } }
}
