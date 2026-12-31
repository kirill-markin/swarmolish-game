import { isLegendary, spellCatalog, spellStats, spellStatus, type Spell } from '../content/spells.ts'
import type { UnitSlot } from '../content/units.ts'
import type { SettlementUnit } from '../content/creatures.ts'
import { faction } from '../content/battle-rules.ts'
import { fireballBurnTicks, fireballFlightTicks, fireballKnockback, fireballSplitTicks } from '../fireball.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import { stepMs } from '../world-core.ts'
import type { GuardSnapshot, MagicEffect, Point, Site } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import { wallReach, type Barriers } from './enclosures.ts'
import type { Shot } from './powers.ts'

type Stats = ReturnType<typeof spellStats>
type Corpse = Point & { slot: UnitSlot, tick: number }
type Field = MagicEffect & { stats: Stats, power: number, origin: Point, strength: number }
type SpellBattle = {
  tick: number
  now: number
  level: BattleInput
  buildings: readonly Site[]
  hp: readonly number[]
  barriers?: Barriers
  guards: readonly GuardSnapshot[]
  nearby: (center: Point, radius: number) => readonly number[]
  lift: (target: number) => void
  clock: Partial<Record<Spell, number>>
  stun: (index: number, ticks: number) => void
  knockBack: (target: number, from: Point, distance: number) => void
  fireball: (center: Point, radius: number, damage: number, knockback: number, silent?: boolean) => void
  hit: (target: number, damage: number, kind: 'fire' | 'blast' | 'arrow', point: Point, from: Point) => void
  ignite: (target: number, sourceX: number, sourceY: number) => void
  heal: (center: Point, radius: number, amount: number) => void
  revive: (corpse: Corpse) => number | undefined
  dismiss: (id: number) => void
}

const ticks = (seconds: number) => Math.round(seconds * 1000 / stepMs)
const inside = (a: Point, b: Point, radius: number) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= radius * radius

// The worker dispatches one command object across the active districts. Share
// charge consumption and the resurrection allowance, but resolve local targets.
const casts = new WeakMap<object, { remaining: number }>()
const recentDeaths = ticks(10)
const maxCorpses = 128

export function createMagic(battle: SpellBattle) {
  const { buildings, hp } = battle
  let revision = 0
  let fields: Field[] = []
  let corpses: Corpse[] = []
  let revived = new Map<number, number>()
  let walls: Field[] = []
  let stopped: Field | undefined

  function remember(point: Point, slot: UnitSlot) {
    if (!battle.level.spells?.has('resurrection')) return
    if (corpses.length === maxCorpses) corpses.shift()
    corpses.push({ x: point.x, y: point.y, slot, tick: battle.tick })
  }

  function rememberEnemy(point: Point, enemy: SettlementUnit) {
    const { level } = battle
    if (!level.spells?.has('resurrection')) return
    const counterpart = Object.values(level.unitSpecs.player).find(unit => unit?.race === enemy.race && unit.art === enemy.art)
    // An unlearned enemy soul takes the form of the wizard's starter swarm.
    remember(point, counterpart?.id ?? level.starter)
  }

  function resurrect(center: Point, stats: Stats, pool: { remaining: number }) {
    for (let i = corpses.length - 1; i >= 0 && pool.remaining > 0; i--) {
      const corpse = corpses[i]
      if (battle.tick - corpse.tick > recentDeaths) break
      if (!inside(corpse, center, stats.radius)) continue
      const id = battle.revive(corpse)
      if (id === undefined) continue
      revived.set(id, battle.tick + ticks(stats.duration))
      corpses.splice(i, 1)
      pool.remaining--
    }
  }

  function soldiers(field: Field) {
    const { level, guards } = battle
    for (const k of battle.nearby(field, field.radius)) {
      const index = k - buildings.length
      const g = guards[index]
      const spec = level.unitSpecs.settlement[index]
      if (!g.hp) continue
      if (field.kind === 'arrowStorm') {
        const damage = Math.ceil(field.stats.density * field.power * (spec.body.armor === 'armored' ? .25 : 1))
        battle.hit(k, damage, 'arrow', g, field)
      } else if (field.kind === 'tornado') {
        if (!g.airborne && spec.art !== 'legendary') battle.lift(k)
        const dx = g.x - field.x, dy = g.y - field.y
        battle.knockBack(k, { x: g.x + dx + dy, y: g.y + dy - dx }, 14)
        battle.hit(k, 8, 'blast', g, field)
      } else if (field.kind === 'shockWave' && !g.airborne) {
        battle.knockBack(k, field, field.stats.knockback * field.power)
        battle.stun(index, ticks(field.stats.duration * field.power))
      }
    }
  }

  function structures(field: Field) {
    const quake = field.kind === 'earthquake'
    const wave = (battle.tick - field.tick) / 15
    const damage = Math.floor(field.stats.damage * (wave + 1) / 4) - Math.floor(field.stats.damage * wave / 4)
    for (let k = 0; k < buildings.length; k++) {
      const spec = battle.level.sites[k], site = buildings[k]
      if (!hp[k] || !inside(site, field, field.radius + spec.radius)) continue
      if (quake) {
        if (!spec.material.ignition) battle.hit(k, damage, 'blast', site, field)
      } else if (spec.material.ignition) {
        if (field.kind === 'tornado') battle.hit(k, 70, 'blast', site, field)
        else {
          battle.hit(k, Math.ceil(field.stats.damage * field.power), 'fire', site, field)
          if (hp[k]) battle.ignite(k, field.x, field.y)
        }
      }
    }
    const walls = battle.barriers
    if (!quake || !walls) return
    walls.nearby(field, field, field.radius, i => {
      const wall = walls.sections[i]
      if (walls.hp[i] && inside(wall, field, field.radius)) {
        battle.hit(buildings.length + battle.guards.length + i, damage, 'blast', wall, field)
      }
      return false
    })
  }

  function crush(field: Field) {
    let best = field.radius, target = -1, point: Point = field
    function consider(k: number, p: Point, size: number) {
      const gap = Math.hypot(p.x - field.x, p.y - field.y) - size
      if (gap > best) return
      best = gap
      target = k
      point = p
    }
    for (const k of battle.nearby(field, field.radius)) {
      const index = k - buildings.length
      const g = battle.guards[index]
      if (g.hp && !g.airborne) consider(k, g, battle.level.unitSpecs.settlement[index].body.radius)
    }
    for (let k = 0; k < buildings.length; k++) {
      if (hp[k]) consider(k, buildings[k], battle.level.sites[k].radius)
    }
    const walls = battle.barriers
    walls?.nearby(field, field, field.radius + wallReach(0), i => {
      if (walls.hp[i]) consider(buildings.length + battle.guards.length + i, walls.aim(i, field.x, field.y), walls.sections[i].geometry.thickness / 2)
      return false
    })
    if (target >= 0) battle.hit(target, Math.ceil(field.stats.damage * field.power), 'blast', point, field)
  }

  function pulse(field: Field) {
    const age = battle.tick - field.tick
    switch (field.kind) {
      case 'fireball':
        if (!age || field.burning && age % fireballBurnTicks === 0) {
          const damage = Math.ceil((age ? 8 : field.stats.damage) * field.power)
          battle.fireball(field, field.radius, damage, age ? 0 : fireballKnockback * field.power, field.silent)
        }
        if (!age) structures(field)
        break
      case 'healing':
        if (!age) battle.heal(field, field.radius, Math.ceil(field.stats.healing * field.power))
        break
      case 'shockWave':
        if (!age) soldiers(field)
        break
      case 'arrowStorm':
        if (age % 10 === 0) soldiers(field)
        break
      case 'giantsFist':
        if (!age) crush(field)
        break
      case 'iceWall':
        if (!age) walls.push(field)
        break
      case 'timeStop':
        if (!age) stopped = field
        break
      case 'tornado': {
        const t = age / (field.until - field.tick - 1)
        field.x = field.origin.x + (field.end!.x - field.origin.x) * t
        field.y = field.origin.y + (field.end!.y - field.origin.y) * t
        if (age % 6 === 0) {
          soldiers(field)
          structures(field)
        }
        break
      }
      case 'earthquake':
        if (age % 15 === 0) structures(field)
        break
    }
  }

  function cast(kind: Spell, target: Point, end?: Point, command?: object) {
    const { level, clock, now, tick } = battle
    if (!level.spells?.has(kind) || isLegendary(kind)) return false
    const stats = spellStats(kind, level.upgrades)
    let pool = command && casts.get(command)
    const silent = !!pool
    if (!pool) {
      const status = spellStatus(kind, level.upgrades, !!level.abilities?.has('magicReserve'), clock[kind], now)
      if (status.charges <= 0) return false
      clock[kind] = status.spentAt
      pool = { remaining: stats.count }
      if (command) casts.set(command, pool)
    }
    if (stats.distance) {
      const dx = (end?.x ?? target.x) - target.x, dy = (end?.y ?? target.y) - target.y
      const distance = Math.hypot(dx, dy)
      const length = kind === 'iceWall' && distance ? Math.min(distance, stats.distance) : stats.distance
      end = { x: target.x + (distance ? dx / distance : 1) * length, y: target.y + (distance ? dy / distance : 0) * length }
    }
    if (kind === 'resurrection') resurrect(target, stats, pool)
    function add(p: Point, at: number, power: number, radius: number, end?: Point) {
      const burning = stats.burning && power >= .5 ? true : undefined
      const duration = kind === 'resurrection' ? 1 : burning ? 4 : stats.duration || .6
      const field: Field = { x: p.x, y: p.y, origin: p, end, kind, stats, power, tick: at, until: at + ticks(duration),
        radius, strength: Math.ceil(stats.strength * power), burning, silent: silent || undefined }
      fields.push(field)
      if (at === tick) pulse(field)
    }
    function release(at: number, power: number) {
      add(target, at, power, stats.radius, kind === 'fireball' ? undefined : end)
      if (!stats.split) return
      for (let j = 0; j < 3; j++) {
        const a = j * Math.PI * 2 / 3
        add({ x: target.x + Math.cos(a) * stats.radius, y: target.y + Math.sin(a) * stats.radius },
          at + fireballSplitTicks, power * .4, stats.radius * .6, target)
      }
    }
    // Finish lethal impacts during the military tick so the world observes
    // transitions to victory and awards each newly cleared district once.
    revision++
    const instant = kind === 'portal' || kind === 'iceWall' || kind === 'protectiveDome' || kind === 'resurrection'
    const flight = kind === 'fireball' ? fireballFlightTicks : 0
    release(tick + (instant ? 0 : flight || 1), 1)
    if (level.abilities?.has('spellEcho') && spellCatalog[kind].tier === 'common') release(tick + 12 + flight, .5)
    return true
  }

  function advance() {
    if (!fields.length && !revived.size) return
    const tick = battle.tick
    for (const [id, until] of revived) {
      if (tick >= until) {
        revived.delete(id)
        battle.dismiss(id)
      }
    }
    if (stopped && tick >= stopped.until) stopped = undefined
    if (walls.length && walls.some(w => tick >= w.until || !w.strength)) walls = walls.filter(w => tick < w.until && w.strength)
    let write = 0
    for (const field of fields) {
      if (tick >= field.until || !field.strength) continue
      fields[write++] = field
      if (tick >= field.tick) pulse(field)
    }
    fields.length = write
  }

  function blocked(x: number, y: number, size: number) {
    if (!walls.length) return false
    for (const wall of walls) {
      if (distanceToSegmentSquared({ x, y }, wall, wall.end!) < (wall.radius + size) ** 2) return true
    }
    return false
  }

  function intercept(from: Point, to: Point) {
    for (const field of fields) {
      if (!field.strength || field.tick > battle.tick || field.kind !== 'protectiveDome' || inside(field, from, field.radius)) continue
      if (distanceToSegmentSquared(field, from, to) <= field.radius ** 2) {
        field.strength--
        return true
      }
    }
    for (const wall of walls) {
      if (!wall.strength) continue
      const end = wall.end!
      const side = (p: Point) => (end.x - wall.x) * (p.y - wall.y) - (end.y - wall.y) * (p.x - wall.x)
      const cross = (p: Point) => (to.x - from.x) * (p.y - from.y) - (to.y - from.y) * (p.x - from.x)
      if (side(from) * side(to) < 0 && cross(wall) * cross(end) <= 0) {
        wall.strength--
        return true
      }
    }
    return false
  }

  function freezeArrows(flights: Map<number, Shot[]>) {
    if (!stopped || !flights.size) return
    const delayed: Shot[] = []
    for (const [impact, batch] of flights) {
      let live = 0
      for (const shot of batch) {
        const t = 1 - (impact - battle.tick) / shot.attack.flightTicks
        const current = { x: shot.x + (shot.toX - shot.x) * t, y: shot.y + (shot.toY - shot.y) * t }
        if (shot.faction === faction.enemy && inside(current, stopped, stopped.radius)) {
          delayed.push({ ...shot, impact: impact + 1 })
        } else batch[live++] = shot
      }
      if (!live) flights.delete(impact)
      else batch.length = live
    }
    for (const shot of delayed) {
      const batch = flights.get(shot.impact)
      if (batch) batch.push(shot)
      else flights.set(shot.impact, [shot])
    }
  }

  function snapshot() {
    const result: MagicEffect[] = []
    for (const field of fields) {
      const flight = field.kind === 'fireball' ? field.end ? fireballSplitTicks : fireballFlightTicks : 0
      if (!field.strength || field.tick - flight > battle.tick) continue
      const { kind, x, y, radius, tick, until, end, burning, silent } = field
      result.push({ kind, x, y, radius, tick, until, end, burning, silent })
    }
    return result
  }

  function save() {
    const recent = corpses.filter(c => battle.tick - c.tick <= recentDeaths)
    if (!fields.length && !recent.length && !revived.size) return
    return structuredClone({ fields, corpses: recent, revived, tick: battle.tick })
  }
  function restore(saved: NonNullable<ReturnType<typeof save>>) {
    ;({ fields, corpses, revived } = saved)
    walls = fields.filter(f => f.kind === 'iceWall' && f.tick <= saved.tick)
    stopped = fields.find(f => f.kind === 'timeStop' && f.tick <= saved.tick)
  }
  return {
    cast, advance, remember, rememberEnemy, blocked, freezeArrows, intercept, snapshot, save, restore,
    portal: (x: number, y: number) => fields.some(f => f.kind === 'portal' && inside(f, { x, y }, f.radius)),
    raised: (id: number) => revived.has(id),
    lifespan: (id: number) => {
      const until = revived.get(id)
      if (until !== undefined) return until - battle.tick
    },
    inherit: (id: number, left: number) => revived.set(id, battle.tick + left),
    forget: (id: number) => revived.delete(id),
    get revision() { return revision },
    get active() { return fields.length > 0 },
    frozen: (p: Point) => !!stopped && inside(stopped, p, stopped.radius),
  }
}

export type Magic = ReturnType<typeof createMagic>
export type SavedMagic = NonNullable<ReturnType<Magic['save']>>
