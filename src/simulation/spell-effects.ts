import type { Spell } from '../content/spells.ts'
import { fireballPulse, moveTornado, schedule, visibleFields, type SpellField } from './world-magic.ts'
import { swapArmySlot, type UnitSlot } from '../content/army-slots.ts'
import type { SettlementUnit } from '../content/creatures.ts'
import { faction } from '../content/battle-rules.ts'
import { armorDamage } from '../content/armor.ts'
import { iceBlocks, pushFromIce } from '../spell-path.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import { stepMs, pursuitRadius } from '../world-core.ts'
import type { GuardSnapshot, Point, Site } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import type { createConditions } from './tactics.ts'
import type { createGrid } from './grid.ts'
import type { createGuards } from './guards.ts'
import { wallReach, type Barriers } from './enclosures.ts'
import { wallBase, type Shot } from './powers.ts'

type Stats = SpellField['stats']
type Corpse = Point & { slot: UnitSlot, tick: number }
type Field = SpellField & { source?: SpellField }
type SpellBattle = {
  tick: number
  now: number
  level: BattleInput
  buildings: readonly Site[]
  hp: readonly number[]
  barriers?: Barriers
  guards: readonly GuardSnapshot[]
  garrison?: Pick<ReturnType<typeof createGuards>, 'moveGuard' | 'occupancy'>
  military: {
    grid: ReturnType<typeof createGrid>
    units: Float32Array
    relocate: (i: number, x: number, y: number) => void
  }
  spellRange: (x: number, y: number) => boolean | undefined
  troopPassage: (x: number, y: number, end: Point, size: number, guard?: GuardSnapshot) => boolean
  nearby: (center: Point, radius: number) => readonly number[]
  lifted: ReturnType<typeof createConditions>['timers']['lifted']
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

const recentDeaths = ticks(10)
const maxCorpses = 128

function crossesIce(wall: Field, from: Point, to: Point, size: number) {
  if (iceBlocks(wall, from, size) || iceBlocks(wall, to, size)) return true
  const path = wall.path ?? [wall, wall.end!]
  const cross = (p: Point) => (to.x - from.x) * (p.y - from.y) - (to.y - from.y) * (p.x - from.x)
  for (let i = 0; i < path.length; i++) {
    const b = path[i]
    if (distanceToSegmentSquared(b, from, to) < (wall.radius + size) ** 2) return true
    if (!i) continue
    const a = path[i - 1]
    const side = (p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
    if (side(from) * side(to) < 0 && cross(a) * cross(b) < 0) return true
  }
  return false
}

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
    if (level.town) return
    for (const k of battle.nearby(field, field.radius)) {
      const index = k - buildings.length
      const g = guards[index]
      const spec = level.unitSpecs.settlement[index]
      if (!g.hp) continue
      if (field.kind === 'arrowStorm') {
        const damage = armorDamage(field.stats.density * field.power, spec.body.armor, 0)
        battle.hit(k, damage, 'arrow', g, field)
      } else if (field.kind === 'tornado') {
        if (!g.airborne && spec.art !== 'legendary' && !battle.lifted.has(k)) {
          battle.lifted.set(k, battle.tick + 21)
          battle.stun(index, 21)
        }
        const dx = g.x - field.x, dy = g.y - field.y
        battle.knockBack(k, { x: g.x + dx + dy, y: g.y + dy - dx }, 14)
        battle.hit(k, 16, 'blast', g, field)
      } else if (field.kind === 'shockWave' && !g.airborne) {
        battle.knockBack(k, field, field.stats.knockback * field.power)
        if (field.stats.duration) battle.stun(index, ticks(field.stats.duration * field.power))
      }
    }
  }

  function structures(field: Field) {
    if (battle.level.town) return
    const quake = field.kind === 'earthquake'
    const wave = (battle.tick - field.tick) / 15
    const damage = Math.floor(field.stats.damage * (wave + 1) / 4) - Math.floor(field.stats.damage * wave / 4)
    for (let k = 0; k < buildings.length; k++) {
      const spec = battle.level.sites[k], site = buildings[k]
      if (!hp[k] || !inside(site, field, field.radius + spec.radius)) continue
      if (quake) {
        if (!spec.material.ignition) battle.hit(k, damage, 'blast', site, field)
      } else if (spec.material.ignition) {
        if (field.kind === 'tornado') battle.hit(k, 140, 'blast', site, field)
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
        battle.hit(wallBase + i, damage, 'blast', wall, field)
      }
      return false
    })
  }

  function crush(field: Field) {
    if (battle.level.town) return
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
      if (walls.hp[i]) consider(wallBase + i, walls.aim(i, field.x, field.y), walls.sections[i].geometry.thickness / 2)
      return false
    })
    if (target >= 0) battle.hit(target, Math.ceil(field.stats.damage * field.power), 'blast', point, field)
  }

  function raiseIce(wall: Field) {
    const { military, garrison, level } = battle
    const { grid, units } = military
    const reach = wall.stats.distance + wall.radius
    function push(p: Point, size: number, self: number, guard?: GuardSnapshot) {
      return pushFromIce(wall, p, size, end => grid.blocker(units, end.x, end.y, self, size) < 0
        && battle.troopPassage(p.x, p.y, end, size, guard))
    }
    for (const i of grid.within(units, wall.x, wall.y, reach, 'placement').slice()) {
      const size = level.unitSpecs.player[units[i + 5] as UnitSlot]!.body.radius
      const p = push({ x: units[i], y: units[i + 1] }, size, i)
      if (p) military.relocate(i, p.x, p.y)
    }
    const defenders = garrison?.occupancy
    if (defenders) {
      for (const offset of defenders.grid.within(defenders.units, wall.x, wall.y, reach, 'placement').slice()) {
        const index = offset / 2
        const guard = battle.guards[index]
        const p = push(guard, level.unitSpecs.settlement[index].body.radius, -1, guard)
        if (p) garrison.moveGuard(index, p.x, p.y)
      }
    }
    walls.push(wall)
  }

  function pulse(field: Field) {
    const age = battle.tick - field.tick
    switch (field.kind) {
      case 'fireball':
        fireballPulse(field, age, (center, radius, damage, force) =>
          battle.fireball(center, radius, damage, force, field.silent))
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
        if (!age) raiseIce(field)
        break
      case 'timeStop':
        if (!age) stopped = field
        break
      case 'tornado': {
        moveTornado(field, age)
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

  function apply(field: Field, pool: { remaining: number }) {
    if (field.kind === 'resurrection') resurrect(field, field.stats, pool)
    fields.push(field)
    if (field.tick === battle.tick) pulse(field)
    revision++
  }

  function cast(kind: Spell, target: Point, end?: Point, path?: readonly Point[]) {
    const { level, clock, now, tick, spellRange } = battle
    if (!spellRange(target.x, target.y) || end && !spellRange(end.x, end.y)
      || path?.some(p => !spellRange(p.x, p.y))) return false
    const created = schedule(level, clock, now, kind, target, end, path)
    if (!created) return false
    const pool = { remaining: created[0].stats.count }
    for (const field of created) {
      field.tick += tick - now
      field.until += tick - now
      apply(field, pool)
    }
    return true
  }

  // Local coordinates keep the combat grids cheap. Rebuild projections on entry
  // without replaying instant hits, spending another charge or duplicating saves.
  function project(sources: readonly SpellField[], home: Point, id: number, pool?: { remaining: number }) {
    if (!pool) {
      fields = fields.filter(f => !f.source)
      walls = walls.filter(f => !f.source)
      if (stopped?.source) stopped = undefined
    }
    const local = (p: Point) => ({ x: p.x - home.x, y: p.y - home.y })
    const offset = battle.tick - battle.now
    for (const source of sources) {
      if (!source.strength || source.district !== undefined && source.district !== id) continue
      const { x, y } = local(source)
      const reach = source.radius + source.stats.distance + pursuitRadius
      if (Math.abs(x) > battle.level.width / 2 + reach || Math.abs(y) > battle.level.height / 2 + reach) continue
      const field: Field = { ...source, source, x, y, origin: local(source.origin), end: source.end && local(source.end),
        path: source.path?.map(local),
        tick: source.tick + offset, until: source.until + offset, silent: true,
        get strength() { return source.strength },
        set strength(value) { source.strength = value } }
      if (pool) apply(field, pool)
      else {
        fields.push(field)
        if (field.tick > battle.tick) continue
        if (field.kind === 'iceWall') walls.push(field)
        if (field.kind === 'timeStop') stopped = field
      }
    }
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
      if (wall.strength && iceBlocks(wall, { x, y }, size)) return true
    }
    return false
  }

  function crosses(x: number, y: number, nx: number, ny: number, size: number) {
    if (!walls.length) return false
    if (blocked(nx, ny, size)) return true
    // A rush can cross an entire wall in one tick.
    if ((nx - x) ** 2 + (ny - y) ** 2 <= 4 * size ** 2) return false
    return walls.some(w => w.strength && crossesIce(w, { x, y }, { x: nx, y: ny }, size))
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
      if (wall.strength && crossesIce(wall, from, to, 0)) {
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
    return visibleFields(fields, battle.tick)
  }

  function save() {
    const recent = corpses.filter(c => battle.tick - c.tick <= recentDeaths)
    const local = fields.filter(field => !field.source)
    if (!local.length && !recent.length && !revived.size) return
    return structuredClone({ fields: local, corpses: recent, revived, tick: battle.tick })
  }
  function restore(saved: NonNullable<ReturnType<typeof save>>) {
    ;({ fields, corpses, revived } = saved)
    walls = fields.filter(f => f.kind === 'iceWall' && f.tick <= saved.tick)
    stopped = fields.find(f => f.kind === 'timeStop' && f.tick <= saved.tick)
  }
  return {
    cast, project, advance, remember, rememberEnemy, blocked, crosses, freezeArrows, intercept, snapshot, save, restore,
    swapCorpses() { for (const corpse of corpses) corpse.slot = swapArmySlot(corpse.slot) },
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
    get hasRevived() { return revived.size > 0 },
    frozen: (p: Point) => !!stopped && inside(stopped, p, stopped.radius),
  }
}

export type Magic = ReturnType<typeof createMagic>
