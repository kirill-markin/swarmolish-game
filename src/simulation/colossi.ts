import { role, type CombatRole } from '../content/combat-roles.ts'
import type { BattleUnit } from '../content/creatures.ts'
import { resolveDamage, type DamageTarget } from '../content/matchups.ts'
import { colossusStep } from '../colossus-step.ts'
import type { Power, UnitSlot } from '../content/units.ts'
import type { GuardSnapshot, Point } from '../world.ts'
import { wallReach, type Barriers } from './enclosures.ts'
import { noTarget, wallBase } from './powers.ts'

type Kind = 'presence' | 'judgment' | 'sacredGround' | 'pillar' | 'hellfire' | 'fireTrail' | 'quake' | 'fissures' | 'harvest' | 'infernalGate' | 'pitch'
export type ColossusEffect = Readonly<Point & {
  kind: Kind, facing: number, length: number, width: number, tick: number, until: number
}>
type Field = ColossusEffect & { source: number, damage: number, ux: number, uy: number }
type Harvest = { healAt: number, gateAt: number, firstKill: number, kills: number }
type Battle = {
  tick: number
  trained: (key: string) => number
  units: Float32Array
  player: Partial<Record<UnitSlot, BattleUnit>>
  settlement: readonly BattleUnit[]
  guards: readonly GuardSnapshot[]
  buildings: readonly Point[]
  barriers?: Barriers
  wizardHandle: number
  tracked: ReadonlyMap<number, number>
  nearby: (player: boolean, p: Point, reach: number) => number[]
  point: (target: number) => Point | undefined
  sizeOf: (target: number) => number
  damageTarget: (target: number) => DamageTarget
  airborne: (target: number) => boolean
  frozen: (p: Point) => boolean
  heal: (target: number, amount: number) => void
  hit: (target: number, damage: number, from: Point, kind: 'melee' | 'fire', attacker: CombatRole, indirect?: boolean) => void
  ignite: (target: number, x: number, y: number) => void
  knockBack: (target: number, from: Point, distance: number) => void
  blind: (index: number, ticks: number) => void
  gate: (slot: UnitSlot, x: number, y: number) => boolean
  slam: (x: number, y: number) => void
}

export function turnLord(facing: number, direction: number): number {
  const offset = direction - facing
  const gap = Math.atan2(Math.sin(offset), Math.cos(offset))
  const step = Math.PI / 36
  return Math.abs(gap) <= step ? direction : facing + Math.sign(gap) * step
}

export function lordAdvance(power: Power, swing: number): boolean {
  return swing >= power.ticks - 40
}

function within(area: ColossusEffect, p: Point, radius: number) {
  const dx = p.x - area.x, dy = p.y - area.y
  return dx * dx + dy * dy <= (area.length + radius) ** 2
}

function inside(area: Field, p: Point, radius: number) {
  if (!area.width) return within(area, p, radius)
  const dx = p.x - area.x, dy = p.y - area.y
  const { ux, uy } = area
  const along = dx * ux + dy * uy
  if (along < -radius || along > area.length + radius) return false
  const width = area.kind === 'hellfire' || area.kind === 'fireTrail'
    ? area.width * Math.max(0, along) / area.length : area.width
  return Math.abs(dy * ux - dx * uy) <= width + radius
}

export function createColossi(battle: Battle) {
  const actors = new Map<number, Harvest>()
  const fields: Field[] = []
  const buildings = battle.buildings.length
  const enhanced = (source: number, key: string) => source < 0 && battle.trained(key) > 0
  const spec = (source: number) => source >= 0 ? battle.settlement[source - buildings]
    : battle.player[battle.units[battle.tracked.get(source)! + 5] as UnitSlot]!
  const swing = (source: number) => source >= 0 ? battle.guards[source - buildings].attackTick
    : battle.units[battle.tracked.get(source)! + 4]
  const facing = (source: number) => source >= 0 ? battle.guards[source - buildings].facing
    : battle.units[battle.tracked.get(source)! + 2]
  const cover = (source: number) => enhanced(source, 'humans.legendary.wings') ? 130 : 84
  const cleave = (source: number) => enhanced(source, 'humans.legendary.cleave') ? 250 : 166

  function join(target: number) {
    actors.set(target, { healAt: 0, gateAt: 0, firstKill: 0, kills: 0 })
  }

  function leave(target: number) {
    actors.delete(target)
  }

  function interrupted(effect: Field) {
    return (effect.kind === 'hellfire' || effect.kind === 'infernalGate') && !actors.has(effect.source)
  }

  function shielded(target: number, x: number, y: number): boolean {
    for (const owner of actors.keys()) {
      if ((owner < 0) !== (target < 0) || owner === target || !battle.airborne(owner)) continue
      const center = battle.point(owner)
      if (center && swing(owner) < spec(owner).powers[0].impactTick && (x - center.x) ** 2 + (y - center.y) ** 2 <= cover(owner) ** 2) return true
    }
    return false
  }

  function field(source: number, kind: Kind, center: Point, length: number, width: number, facing: number, ticks: number, damage: number) {
    const tick = battle.tick
    const effect = { source, kind, x: center.x, y: center.y, length, width, facing, tick, until: tick + ticks,
      damage, ux: Math.cos(facing), uy: Math.sin(facing) }
    fields.push(effect)
    return effect
  }

  function death(target: number, x: number, y: number) {
    const tick = battle.tick
    for (const [source, harvest] of actors) {
      if (source === target && spec(source).race === 'humans' && enhanced(source, 'humans.legendary.pillar')) {
        field(source, 'pillar', { x, y }, 100, 0, 0, 18, 450)
      }
      if ((source < 0) === (target < 0) || spec(source).race !== 'demons') continue
      const lord = battle.point(source)
      const reach = enhanced(source, 'demons.legendary.gates') ? 165 : 100
      if (!lord || (x - lord.x) ** 2 + (y - lord.y) ** 2 > reach ** 2) continue
      if (tick >= harvest.healAt) {
        harvest.healAt = tick + 10
        battle.heal(source, 70)
        field(source, 'harvest', { x, y }, 18, 0, 0, 10, 0)
      }
      if (!enhanced(source, 'demons.legendary.gates') || tick < harvest.gateAt) continue
      if (!harvest.kills || tick - harvest.firstKill > 60) {
        harvest.kills = 0
        harvest.firstKill = tick
      }
      if (++harvest.kills >= 8) {
        harvest.kills = 0
        harvest.gateAt = tick + 450
        field(source, 'infernalGate', { x, y }, 22, 0, 0, 36, 0)
      }
    }
  }

  function troops(area: Field, players: boolean, visit: (target: number) => void) {
    for (const target of battle.nearby(players, area, Math.hypot(area.length, area.width))) {
      const p = battle.point(target)
      if (p && inside(area, p, battle.sizeOf(target))) visit(target)
    }
  }

  function primary(source: number) {
    const power = spec(source).powers[0]
    if (power.shape !== 'forwardCircle') throw new RangeError('A colossus needs a directional attack.')
    return power
  }

  function pulse(area: Field) {
    const { source, kind, x, y, damage } = area
    if (kind === 'sacredGround') {
      troops(area, source < 0, target => {
        if (target !== battle.wizardHandle) battle.heal(target, 20)
      })
      return
    }
    const attacker = kind === 'judgment' || kind === 'pillar' ? role.judge : role.lord
    const indirect = kind === 'fireTrail' || kind === 'fissures' || kind === 'pillar'
    const quake = kind === 'quake'
    const fire = kind === 'hellfire' || kind === 'fireTrail' || kind === 'fissures'
    const attack = kind === 'judgment' || kind === 'hellfire' ? { ...primary(source), damage } : undefined
    const amount = (target: number) => attack ? resolveDamage(attack, battle.damageTarget(target)) : damage
    troops(area, source >= 0, target => {
      if ((quake || fire) && battle.airborne(target)) return
      if (quake) battle.knockBack(target, area, 35)
      battle.hit(target, amount(target), area, fire ? 'fire' : 'melee', attacker, indirect)
    })
    if (source >= 0) return
    if (!quake) {
      for (let i = 0; i < buildings; i++) {
        const site = battle.buildings[i]
        if (!inside(area, site, battle.sizeOf(i)) || !battle.point(i)) continue
        battle.hit(i, amount(i), area, fire ? 'fire' : 'melee', attacker, indirect)
        if (fire) battle.ignite(i, x, y)
      }
    }
    const walls = battle.barriers
    if (!walls || kind === 'fireTrail' || kind === 'fissures') return
    const end = area.width ? { x: x + area.ux * area.length, y: y + area.uy * area.length } : area
    walls.nearby(area, end, wallReach(0) + (area.width || area.length), i => {
      if (!walls.hp[i]) return false
      const p = walls.aim(i, x, y)
      const target = wallBase + i
      if (inside(area, p, battle.sizeOf(target))) battle.hit(target, quake ? damage * 10 : amount(target), area, 'melee', attacker, indirect)
      return false
    })
  }

  function stomp(source: number, before: number, after: number) {
    if (!colossusStep(before, after)) return
    const origin = battle.point(source)!
    const reach = 32
    for (const target of battle.nearby(source >= 0, origin, reach)) {
      if (target === battle.wizardHandle || !battle.point(target) || battle.airborne(target) || battle.sizeOf(target) > 6) continue
      battle.hit(target, 65, origin, 'melee', role.lord)
    }
    if (source >= 0) return
    for (const [i, site] of battle.buildings.entries()) {
      if ((site.x - origin.x) ** 2 + (site.y - origin.y) ** 2 > (reach + battle.sizeOf(i)) ** 2) continue
      battle.hit(i, 150, origin, 'melee', role.lord)
    }
  }

  function release(source: number) {
    const origin = battle.point(source)!
    const power = primary(source), direction = facing(source)
    battle.slam(origin.x, origin.y)
    if (spec(source).race === 'humans') {
      const area = field(source, 'sacredGround', origin, cleave(source), 20, direction,
        enhanced(source, 'humans.legendary.cleave') ? 120 : 70, 0)
      pulse({ ...area, kind: 'judgment', damage: power.damage })
      if (enhanced(source, 'humans.legendary.blind')) {
        troops({ ...area, length: 72, width: 0 }, false, target => battle.blind(target - buildings, 14))
      }
    } else {
      const wide = enhanced(source, 'demons.legendary.hellfire')
      const cone = field(source, 'hellfire', origin, wide ? 184 : 136, wide ? 94 : 59, direction, 36, Math.ceil(power.damage / 6))
      pulse(field(source, 'quake', origin, 80, 0, 0, 15, 35))
      if (enhanced(source, 'demons.legendary.fissures')) field(source, 'fissures', origin, 80, 0, 0, 65, 30)
      pulse(cone)
    }
  }

  function pitch(center: Point) {
    field(noTarget, 'pitch', center, 56, 0, 0, 121, 20)
  }

  function advance() {
    const tick = battle.tick
    let scorched: Set<number> | undefined
    for (let i = fields.length - 1; i >= 0; i--) {
      const effect = fields[i]
      const { source, kind } = effect
      if (interrupted(effect)) {
        fields.splice(i, 1)
      } else if (kind === 'hellfire' && source >= 0 && battle.frozen(effect)) {
        fields[i] = { ...effect, tick: effect.tick + 1, until: effect.until + 1 }
      } else if (tick >= effect.until) {
        fields.splice(i, 1)
        if (kind === 'hellfire' && enhanced(source, 'demons.legendary.burningGround')) {
          field(source, 'fireTrail', effect, effect.length, effect.width, effect.facing, 78, 36)
        }
      } else {
        const elapsed = tick - effect.tick
        if (kind === 'pitch') {
          // A shared pulse keeps overlapping pools from multiplying damage.
          if (tick % 12) continue
          troops(effect, false, target => {
            if (battle.airborne(target) || scorched?.has(target)) return
            scorched ??= new Set()
            scorched.add(target)
            battle.hit(target, effect.damage, effect, 'fire', role.catapult, true)
          })
        } else if (kind === 'pillar') {
          if (elapsed === 1) pulse(effect)
        } else if (kind === 'hellfire') {
          if (elapsed > 0 && elapsed % 6 === 0) pulse(effect)
        } else if (kind === 'sacredGround' || kind === 'fireTrail' || kind === 'fissures') {
          if (elapsed > 0 && elapsed % 12 === 0) pulse(effect)
        }
      }
    }
  }

  function reinforce() {
    for (const gate of fields) {
      if (gate.kind !== 'infernalGate' || interrupted(gate)) continue
      const elapsed = battle.tick - gate.tick
      if (elapsed % 9) continue
      const imp = Object.values(battle.player).find(s => s?.race === 'demons' && s.art === 'worker')
      if (!imp) continue
      for (let i = 0; i < 8; i++) {
        const angle = (elapsed / 9 + i) * Math.PI / 4
        if (battle.gate(imp.id, gate.x + 14 * Math.cos(angle), gate.y + 14 * Math.sin(angle))) break
      }
    }
  }

  function snapshot() {
    const effects: ColossusEffect[] = fields.filter(effect => !interrupted(effect))
    const tick = battle.tick
    for (const source of actors.keys()) {
      const center = battle.point(source)
      if (!center || spec(source).race !== 'humans') continue
      const frame = swing(source), impact = spec(source).powers[0].impactTick
      const { x, y } = center
      if (frame < impact && battle.airborne(source)) {
        effects.push({ kind: 'presence', x, y, facing: 0, length: cover(source), width: 0, tick, until: tick + 1 })
      }
      if (frame >= 0 && frame < impact) {
        effects.push({ kind: 'judgment', x, y, facing: facing(source), length: cleave(source), width: 20,
          tick: tick - frame, until: tick - frame + impact })
      }
    }
    return effects.length ? effects : undefined
  }

  function save() {
    return structuredClone({ actors, fields })
  }

  function restore(saved: ReturnType<typeof save>) {
    actors.clear()
    for (const [key, state] of saved.actors) actors.set(key, state)
    fields.push(...saved.fields)
  }

  return { join, leave, death, shielded, stomp, release, pitch, advance, reinforce, snapshot, save, restore }
}
