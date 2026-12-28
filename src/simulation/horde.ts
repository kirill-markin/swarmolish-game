import { createArchery } from './archery.ts'
import { createBattery } from './bombard.ts'
import { abilities as skills, baseRanks, cooldown, duration, trainArmy, type Spell } from '../progression.ts'
import { materials } from '../content/buildings.ts'
import { baseDamage, infantry, troop, type Faction, type Troop } from '../content/creatures.ts'
import {
  crossingTicks, damageTicks, deathStride, deathTicks, effectTicks, eraserRadius, isVictory, maxDeaths, radius, siteMaterial, siteSpec, stepMs, stride, troopSpacing, vanishTicks,
  type Arrow, type CombatEffect, type Damage, type Erasure, type GameSnapshot, type GuardSnapshot, type Heal, type Level, type Point, type Repair,
} from '../world.ts'
import { crossesWater, overlapsWater, protectedGround, span, thickness } from '../fort.ts'
import { obstruction } from '../terrain.ts'
import { navigation } from './navigation.ts'
import { createSiege } from './siege.ts'
import type { SpawnPoint } from './stroke.ts'
import { createGrid } from './grid.ts'
import { advanceGuards, createGuards, turns } from './guards.ts'
import { createPerimeter } from './perimeter.ts'
import { healGuards, repairAllowance, repairBuildings, repairInterval } from './support.ts'

// Infantry count consecutive blocked checks. Archers remember when to keep backing up.
const retreat = -1
const blockedChecks = 3
const rankOffsets = [0, troopSpacing / 2, -troopSpacing / 2]

export function createHorde(level: Level, sessionId: number) {
  const { troops, block, siegeRange } = trainArmy(level.upgrades ?? baseRanks)
  const bow = troops[troop.archer].attacks[0]
  let shieldCharge = 0
  const { fort, roster, abilities } = level
  const shieldWall = abilities?.has('shieldWall')
  const lastBlast = abilities?.has('lastBlast')
  const fire = abilities?.has('fireArrows') && skills.fireArrows
  const multishot = abilities?.has('multishot')
  const siegeDamage = abilities?.has('siegecraft') ? 1.5 : 1
  const guardDamage = abilities?.has('deadeye') ? 2 : 1
  const castAt: Partial<Record<Spell, number>> = {}
  const buildings = [...level.buildings, ...level.towers]
  const { approach, pace } = navigation(level)
  const siege = fort && createSiege(fort, buildings[fort.keep], abilities)
  if (siege?.moat) {
    for (const [i, home] of level.guards.entries()) {
      if (siege.blocked(home.x, home.y, home.creature.body.radius)) {
        throw new RangeError(`Guard ${i} at (${home.x}, ${home.y}) overlaps the fort or moat`)
      }
    }
  }
  const wallHp = siege?.hp ?? []
  const hp = buildings.map(b => b.maxHp)
  const repairBudget = buildings.map(repairAllowance)
  const burning = buildings.map(() => 0)
  const nextBurn = buildings.map(() => 0)
  const burnStats = fire ? buildings.map((_, i) => {
    const material = materials[siteMaterial(level, i)]
    return {
      duration: Math.max(1, Math.round(fire.pulses * material.burnPulseScale)) * fire.interval,
      damage: Math.max(1, Math.round(fire.damage * material.burnDamageScale)),
    }
  }) : []
  let repairs: Repair[] = []
  let heals: Heal[] = []
  const grid = createGrid()
  const { guards, deploy, fallen, training } = createGuards(level, hp, grid, clearOfEnemies)
  const objectives = [...buildings, ...guards]
  const sizes = [
    ...buildings.map((_, i) => siteSpec(level, i).radius),
    ...level.guards.map(g => g.creature.body.radius),
  ]
  const battery = createBattery(level, grid)
  const archery = createArchery(level, hp, wallHp, grid)
  const perimeters = sizes.map(size => createPerimeter(size + radius + infantry.attacks[0].trigger))
  const erasures: Erasure[] = []
  const effects: CombatEffect[] = []
  const damageEvents: Damage[] = []
  const deaths = new Float64Array(maxDeaths * deathStride)
  let deathLength = 0
  let units = new Float32Array(256 * stride)
  let targets = new Uint8Array(units.length / stride)
  let movement = new Int8Array(targets.length)
  let health = new Float32Array(targets.length)
  let shields = new Uint8Array(targets.length)
  const arrows: Arrow[] = []
  let selected: Troop = roster?.[0] ?? troop.infantry
  let count = 0
  let tick = 0
  let hits = 0
  const impacts = { bladeStone: 0, bladeArmor: 0, arrowStone: 0, arrowArmor: 0, slam: 0, blast: 0, breach: 0, collapse: 0 }
  let casualties = 0
  let rosterRevision = 0
  let cleared = isVictory({ hp, guards })

  function cast(spell: Spell): void {
    if (cleared || !level.spells?.has(spell)) return
    const last = castAt[spell]
    if (last === undefined || (tick - last) * stepMs >= cooldown * 1000) castAt[spell] = tick
  }

  function active(spell: Spell): boolean {
    const start = castAt[spell]
    return start !== undefined && tick - start <= Math.round(duration * 1000 / stepMs)
  }

  function enemyHp(k: number): number {
    if (k >= objectives.length) return wallHp[k - objectives.length]
    return k < buildings.length ? hp[k] : guards[k - buildings.length].hp
  }

  function visible(from: Point, x: number, y: number): boolean {
    return !siege || !hp[fort!.keep] || siege.visible(from, x, y)
  }

  function reach(kind: Troop, target: number): number {
    return kind === troop.archer && target < buildings.length ? siegeRange : troops[kind].attacks[0].trigger
  }

  function nearestObjective(x: number, y: number, kind: Troop): number {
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

  function chooseTarget(x: number, y: number, kind: Troop): number {
    const target = nearestObjective(x, y, kind)
    if (kind !== troop.infantry || target !== fort?.keep) return target
    const section = siege!.sectionAhead(x, y)
    return section < 0 ? target : objectives.length + section
  }

  function clearOfEnemies(x: number, y: number, size: number, self: GuardSnapshot | null): boolean {
    if (obstruction(level, x, y, size) || siege?.blocked(x, y, size)) return false
    if (self?.hp && siege?.moat && crossesWater(siege.moat, self.x, self.y, x, y, size)) return false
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

  function spawn(point: SpawnPoint): void {
    if (cleared) return
    const x = Math.fround(point.x)
    const y = Math.fround(point.y)
    if (fort && hp[fort.keep] && protectedGround(level, x, y)) return
    if (grid.blocker(units, x, y, -1) >= 0 || !clearOfEnemies(x, y, radius, null)) return
    const i = count * stride
    if (i === units.length) {
      const grown = new Float32Array(units.length * 2)
      grown.set(units)
      units = grown
      const next = new Uint8Array(units.length / stride)
      next.set(targets)
      targets = next
      const nextMovement = new Int8Array(next.length)
      nextMovement.set(movement)
      movement = nextMovement
      const nextHealth = new Float32Array(next.length)
      nextHealth.set(health)
      health = nextHealth
      const nextShields = new Uint8Array(next.length)
      nextShields.set(shields)
      shields = nextShields
    }
    grid.insert(units, i, x, y)
    if (point.reserve) effects.push({ kind: 'reserves', x, y, tick })
    units[i + 5] = selected
    movement[count] = 0
    health[count] = troops[selected].body.maxHp
    shields[count] = shieldWall && selected === troop.infantry ? 1 : 0
    const k = chooseTarget(x, y, selected)
    targets[count] = k
    const target = objectives[k] ?? fort!.walls[k - objectives.length]
    units[i + 2] = Math.atan2(target.y - y, target.x - x)
    units[i + 3] = (count * 5) % 12
    units[i + 4] = -1
    count++
  }

  function recordDeath(x: number, y: number, faction: Faction, blast: boolean): void {
    if (deathLength === deaths.length) {
      deaths.copyWithin(0, deathStride)
      deathLength -= deathStride
    }
    deaths[deathLength] = x
    deaths[deathLength + 1] = y
    deaths[deathLength + 2] = faction
    deaths[deathLength + 3] = tick
    deaths[deathLength + 4] = Number(blast)
    deathLength += deathStride
  }

  function hurt(i: number, damage: number): void {
    if (active('aegis')) return
    const index = i / stride
    if (block && units[i + 5] === troop.infantry) {
      shieldCharge += block
      if (shieldCharge >= 100) {
        shieldCharge -= 100
        effects.push({ kind: 'shields', x: units[i], y: units[i + 1], tick })
        return
      }
    }
    const life = health[index]
    const saved = shields[index] && damage >= life
    health[index] = saved ? baseDamage : Math.max(0, life - damage)
    const amount = life - health[index]
    if (amount > 0) damageEvents.push({ kind: 'incoming', x: units[i], y: units[i + 1], tick, amount })
    if (saved) {
      shields[index] = 0
      effects.push({ kind: 'shieldWall', x: units[i], y: units[i + 1], tick })
      return
    }
    if (health[index] > 0) return
    casualties++
    const blast = !!lastBlast && units[i + 5] === troop.infantry
    recordDeath(units[i], units[i + 1], infantry.faction, blast)
    if (blast) {
      impacts.blast++
      const x = units[i], y = units[i + 1]
      for (let k = 0; k < objectives.length; k++) {
        const enemy = objectives[k]
        const dx = enemy.x - x, dy = enemy.y - y
        const squared = dx * dx + dy * dy
        if (enemyHp(k) && squared <= (sizes[k] + skills.lastBlast.radius) ** 2 && visible(enemy, x, y)) {
          const edge = sizes[k] / Math.sqrt(squared)
          strike(k, skills.lastBlast.damage, 'blast', enemy.x - dx * edge, enemy.y - dy * edge)
        }
      }
    }
    remove(i)
  }

  function erase({ x, y }: Point): void {
    if (cleared) return
    const nearby = grid.within(units, x, y, eraserRadius)
    nearby.sort((a, b) => b - a)
    for (const i of nearby) {
      erasures.push({ x: units[i], y: units[i + 1], facing: units[i + 2], kind: units[i + 5] as Troop, tick })
      remove(i)
    }
  }

  function remove(i: number): void {
    rosterRevision++
    const index = i / stride
    const last = --count * stride
    grid.compact(units, i, last)
    if (last !== i) {
      units.copyWithin(i, last, last + stride)
      targets[index] = targets[count]
      movement[index] = movement[count]
      health[index] = health[count]
      shields[index] = shields[count]
    }
    units.fill(0, last, last + stride)
  }

  function strike(k: number, damage: number, kind: Exclude<Damage['kind'], 'incoming' | 'sappers'>, x: number, y: number): void {
    hits++
    damageEvents.push({ kind, x, y, tick, amount: Math.min(enemyHp(k), damage) })
    if (k >= objectives.length) {
      siege!.damage(k - objectives.length, damage, ({ x, y }, amount) => {
        effects.push({ kind: 'sappers', x, y, tick })
        damageEvents.push({ kind: 'sappers', x, y, tick, amount })
      })
      if (!enemyHp(k)) impacts.breach++
      return
    }
    if (k < buildings.length) {
      hp[k] = Math.max(0, hp[k] - damage)
      if (!hp[k]) {
        burning[k] = 0
        impacts.collapse++
        if (k === fort?.keep) siege!.collapse()
      }
    } else {
      const index = k - buildings.length
      const g = guards[index]
      g.hp = Math.max(0, g.hp - damage)
      if (!g.hp) {
        fallen(index, tick)
        recordDeath(g.x, g.y, level.guards[index].creature.faction, false)
      }
    }
    if (!enemyHp(k)) cleared = isVictory({ hp, guards })
  }

  function tryPass(i: number, j: number, dx: number, dy: number, speed: number): boolean {
    const index = i / stride
    const checks = movement[index] + 1
    movement[index] = 0
    if (units[j + 5] !== troop.archer || units[j + 4] < -1) return false
    // At an intact wall the archers ahead are looking for an opening and cannot fire.
    if (targets[index] < objectives.length && units[j + 4] === -1 && movement[j / stride] !== retreat) return false
    const x = units[i], y = units[i + 1]
    const across = units[j] - x, down = units[j + 1] - y
    if (across * dx + down * dy <= radius * speed) return false
    if (checks < blockedChecks) {
      movement[index] = checks
      return false
    }
    const midX = x + across / 2, midY = y + down / 2
    const diameter = Math.hypot(across, down)
    // The pair traces opposite semicircles around the midpoint.
    if (obstruction(level, midX, midY, radius + diameter / 2)) return false
    if (siege?.moat && overlapsWater(siege.moat, midX, midY, radius + diameter / 2)) return false
    if (!visible({ x, y }, units[j], units[j + 1]) || !clearOfEnemies(midX, midY, radius, null)) return false

    // Both footprints are equal. Exchange occupied slots without opening a gap for a third unit.
    grid.move(units, i, units[j], units[j + 1])
    grid.move(units, j, x, y)
    units[i + 2] = Math.atan2(down, across)
    units[j + 2] = Math.atan2(-down, -across)
    units[i + 3] = units[j + 3] = diameter
    units[i + 4] = units[j + 4] = -1 - tick
    return true
  }

  function shoot(x: number, y: number, target: number, dx: number, dy: number, distance: number): void {
    const edge = 1 - sizes[target] / distance
    arrows.push({
      x, y, toX: x + dx * edge, toY: y + dy * edge, target, impact: tick + bow.flightTicks,
      flaming: !!fire && target < buildings.length,
    })
  }

  function secondShot(x: number, y: number, first: number): void {
    for (let k = 0; k < objectives.length; k++) {
      if (k === first || !enemyHp(k)) continue
      const goal = objectives[k]
      const dx = goal.x - x, dy = goal.y - y
      const distance = Math.hypot(dx, dy)
      const gap = distance - sizes[k] - radius
      if (gap < bow.minRange || gap > reach(troop.archer, k) || !visible(goal, x, y)) continue
      shoot(x, y, k, dx, dy, distance)
      return
    }
  }

  function clearPassage(x: number, y: number, dx: number, dy: number, length: number): boolean {
    // Cover the whole segment with overlapping discs, including the space between samples.
    const steps = Math.ceil(length / radius)
    const size = radius + length / (2 * steps)
    for (let step = 0; step < steps; step++) {
      const t = (step + 0.5) / steps
      const px = x + dx * t, py = y + dy * t
      if (!clearOfEnemies(px, py, size, null)) return false
      for (const k of grid.within(units, px, py, size + radius)) {
        if (units[k + 5] !== troop.archer || movement[k / stride] === retreat) return false
      }
    }
    return true
  }

  function joinRank(i: number, j: number, target: number, range: number): boolean {
    if (units[j + 5] !== troop.archer || units[j + 4] < 0 || targets[j / stride] !== target) return false
    const goal = objectives[target]
    const x = units[i], y = units[i + 1]
    const tx = goal.x - units[j], ty = goal.y - units[j + 1]
    const distance = Math.hypot(tx, ty)
    const ux = tx / distance, uy = ty / distance
    if ((units[j] - x) * ux + (units[j + 1] - y) * uy < radius) return false

    for (let row = 1; row <= 3; row++) {
      const forward = row * troopSpacing
      for (const offset of rankOffsets) {
        const nx = Math.fround(units[j] + ux * forward - uy * offset)
        const ny = Math.fround(units[j + 1] + uy * forward + ux * offset)
        if (grid.blocker(units, nx, ny, i) >= 0) continue
        const gap = Math.hypot(goal.x - nx, goal.y - ny) - sizes[target] - radius
        if (gap < bow.resumeRange || gap > range || !visible(goal, nx, ny)) continue
        // Keep gates and single-section breaches available for the infantry queue.
        if (siege?.blocked(nx, ny, 2 * troopSpacing)) continue
        if (Math.abs(nx) > level.width / 2 - radius || Math.abs(ny) > level.height / 2 - radius) continue
        const dx = nx - x, dy = ny - y
        const length = Math.hypot(dx, dy)
        if (!clearPassage(x, y, dx, dy, length)) continue
        grid.move(units, i, nx, ny)
        units[i + 2] = Math.atan2(dy, dx)
        units[i + 3] = -length
        units[i + 4] = -1 - tick
        return true
      }
    }
    return false
  }

  function advance(): void {
    if (cleared) return
    tick++
    const power = active('fury') ? 2 : 1
    const haste = active('haste') ? 1.5 : 1
    let faded = 0
    while (faded < erasures.length && tick - erasures[faded].tick >= vanishTicks) faded++
    if (faded) erasures.splice(0, faded)
    let finished = 0
    while (finished < effects.length && tick - effects[finished].tick >= effectTicks) finished++
    if (finished) effects.splice(0, finished)
    let fadedHits = 0
    while (fadedHits < damageEvents.length && tick - damageEvents[fadedHits].tick >= damageTicks) fadedHits++
    if (fadedHits) damageEvents.splice(0, fadedHits)
    let expired = 0
    while (expired < deathLength && tick - deaths[expired + 3] >= deathTicks) expired += deathStride
    if (expired) {
      deaths.copyWithin(0, expired, deathLength)
      deathLength -= expired
    }
    impacts.slam += advanceGuards(level, hp, guards, units, grid, clearOfEnemies, visible, hurt, pace)
    const shells = battery.advance(tick, hp, units, hurt)
    impacts.blast += shells
    archery.advance(tick, units, hurt)
    if (fire) {
      for (let k = 0; k < burning.length; k++) {
        if (!burning[k]) continue
        burning[k]--
        if (tick === nextBurn[k]) {
          nextBurn[k] += fire.interval
          strike(k, burnStats[k].damage, 'fire', buildings[k].x, buildings[k].y)
        }
      }
    }
    let landed = 0
    while (landed < arrows.length && arrows[landed].impact <= tick) {
      const { target, flaming, toX, toY } = arrows[landed++]
      if (!enemyHp(target)) continue
      if (target < buildings.length) impacts.arrowStone++
      else impacts.arrowArmor++
      strike(target, bow.damage * power * (target < buildings.length ? siegeDamage : guardDamage), 'arrow', toX, toY)
      if (flaming && fire && hp[target]) {
        if (!burning[target]) nextBurn[target] = tick + fire.interval
        burning[target] = burnStats[target].duration
      }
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
      if (units[i + 4] < -1) {
        if (tick + units[i + 4] + 1 < crossingTicks(units[i + 3])) continue
        units[i + 4] = -1
        units[i + 3] = 0
      }
      const kind = units[i + 5] as Troop
      const { body, attacks: [attack] } = troops[kind]
      const check = (index + tick) % 4 === 0
      let target = targets[index]
      const watchGuards = attack.shape === 'arrow' && guards.length > 0
      if (!enemyHp(target) || (check && (units[i + 4] < 0 || watchGuards || target >= objectives.length))) {
        const next = chooseTarget(x, y, kind)
        if (target !== next) {
          target = targets[index] = next
          units[i + 4] = -1
          movement[index] = 0
        }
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
      const gap = distance - size - radius
      const backing = attack.shape === 'arrow' && gap < (movement[index] === retreat ? attack.resumeRange : attack.minRange)
      const range = reach(kind, target)
      if (!backing && gap <= range && (attack.shape === 'single' || visible(goal, x, y))) {
        movement[index] = 0
        units[i + 2] = Math.atan2(ty, tx)
        const swing = units[i + 4] < 0 ? index % 6 : (units[i + 4] + 1) % attack.ticks
        if (units[i + 3] < 0) units[i + 3] = 0
        units[i + 4] = swing
        if (attack.shape === 'arrow') {
          if (swing === attack.impactTick - attack.flightTicks) {
            if (multishot) secondShot(x, y, target)
            shoot(x, y, target, tx, ty, distance)
          }
        } else if (swing === attack.impactTick) {
          if (wall || target < buildings.length) impacts.bladeStone++
          else impacts.bladeArmor++
          const damage = wall ? attack.wallDamage : attack.damage * (target < buildings.length ? siegeDamage : 1)
          const edge = 1 - size / distance
          strike(target, damage * power, 'melee', x + tx * edge, y + ty * edge)
          if (cleared) return
        }
        continue
      }
      units[i + 4] = -1
      if (attack.shape === 'arrow') movement[index] = backing ? retreat : 0
      const turn = backing || wall ? 0 : perimeter.direction(tx, ty, distance)
      if (!backing) {
        const destination = wall ? buildings[fort!.keep] : goal
        const waypoint = approach(x, y, destination)
        const aim = waypoint !== destination ? waypoint
          : !wall && siege && (target === fort?.keep || siege.moat) ? siege.approach(x, y, goal) : undefined
        if (aim) {
          tx = aim.x - x
          ty = aim.y - y
          distance = Math.sqrt(tx * tx + ty * ty)
        }
      }
      const speed = (backing ? -attack.retreatSpeed : body.speed * haste) * pace(x, y)
      const dx = (turn ? ty * turn : tx) * speed / distance
      const dy = (turn ? -tx * turn : ty) * speed / distance
      if (backing) units[i + 2] = Math.atan2(ty, tx)
      const checkPass = check && (attack.shape === 'single' || (gap > range && gap < range + 2 * radius + speed))
      const side = turn || (index % 2 ? 1 : -1)
      for (const [cos, sin] of turns) {
        let nx = Math.fround(x + dx * cos - dy * sin * side)
        let ny = Math.fround(y + dy * cos + dx * sin * side)
        if (backing) {
          // Slide along the map edge.
          if (Math.abs(nx) > level.width / 2 - radius && Math.abs(nx) > Math.abs(x)) nx = x
          if (Math.abs(ny) > level.height / 2 - radius && Math.abs(ny) > Math.abs(y)) ny = y
          if (siege?.moat && crossesWater(siege.moat, x, y, nx, ny, radius)) {
            if (overlapsWater(siege.moat, nx, y, radius)) nx = x
            else ny = y
          }
          if ((nx - x) * tx + (ny - y) * ty > 0) continue
          if (Math.abs(nx - x) + Math.abs(ny - y) < attack.retreatSpeed / 2) continue
        }
        const blocker = grid.blocker(units, nx, ny, i)
        if (blocker >= 0) {
          if (checkPass && cos === 1) {
            const passed = attack.shape === 'single'
              ? tryPass(i, blocker, dx, dy, speed)
              : joinRank(i, blocker, target, range)
            if (passed) break
          }
          continue
        }
        if (checkPass && cos === 1) movement[index] = 0
        if (siege?.moat && crossesWater(siege.moat, x, y, nx, ny, radius)) continue
        if (!clearOfEnemies(nx, ny, radius, null)) continue
        grid.move(units, i, nx, ny)
        if (!backing) units[i + 2] = Math.atan2(ny - y, nx - x)
        units[i + 3] = (Math.max(0, units[i + 3]) + (backing ? 12 + speed : speed)) % 12
        break
      }
      if (units[i + 3] >= 0 && units[i + 4] === -1 && units[i] === x && units[i + 1] === y) {
        units[i + 3] = -tick
      }
    }
    // Resolve support after damage so demolition on a deployment or repair tick wins.
    deploy(tick, units)
    if (tick % repairInterval === 0) {
      repairs = repairBuildings(level, buildings, hp, repairBudget, tick)
      heals = healGuards(level, hp, guards, tick)
    }
  }

  function snapshot(buffer: ArrayBuffer | undefined): GameSnapshot {
    const storage = buffer?.byteLength === units.byteLength ? new Float32Array(buffer) : new Float32Array(units.length)
    // Copy the zeroed tail too, since the entire buffer travels between sessions.
    storage.set(units)
    return {
      castAt: { ...castAt },
      sessionId, hp: hp.slice(), wallHp: wallHp.slice(), data: storage.subarray(0, count * stride), count, hits, tick, impacts: { ...impacts },
      burning: burning.slice(), repairBudget: repairBudget.slice(), repairs, heals, training: training(tick), bolts: archery.bolts.slice(), shells: battery.shells.slice(), arrows: arrows.slice(),
      damage: damageEvents.slice(), effects: effects.slice(), erasures: erasures.slice(), guards: guards.map(g => ({ ...g })),
      deaths: deaths.slice(0, deathLength), casualties, rosterRevision,
    }
  }

  function select(kind: Troop): void {
    if (!roster || roster.includes(kind)) selected = kind
  }

  return { spawn, erase, select, cast, advance, snapshot, get cleared() { return cleared } }
}
