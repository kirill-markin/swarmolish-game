import { role, type CombatRole } from '../content/combat-roles.ts'
import type { Faction } from '../content/creatures.ts'
import { faction } from '../content/battle-rules.ts'
import { demolitionTroopSplash, resolveDamage, type DamageTarget } from '../content/matchups.ts'
import type { Ranks } from '../content/training.ts'
import type { Attack, Body, Power } from '../content/units.ts'
import { guardStrike } from '../world-core.ts'
import type { CombatCue, GameSnapshot, Point } from '../world.ts'
import type { createConditions } from './tactics.ts'

type Bow = Extract<Power, { shape: 'arrow' }>
type Field = {
  friendly: boolean
  tick: number
  wizard: number
  buildings: readonly Point[]
  upgrades: Ranks | undefined
  trained: (key: string) => number
  point: (target: number) => Point | undefined
  sizeOf: (target: number) => number
  body: (target: number) => Body | undefined
  health: (target: number) => number
  airborne: (target: number) => boolean
  damageTarget: (target: number) => DamageTarget
  visible: (from: Point, x: number, y: number) => boolean
  nearby: (player: boolean, source: Point, range: number) => number[]
  hit: (target: number, amount: number, from: Point, kind: 'melee' | 'blast' | 'arrow', attacker: CombatRole | undefined, indirect?: boolean) => void
  shoot: (owner: Faction, power: Bow, from: Point, target: number, goal: Point) => void
  aimAt: (target: number, x: number, y: number) => Point | undefined
  fuseTarget: (owner: number) => number | undefined
  heal: (target: number, amount: number) => void
  knockBack: (target: number, from: Point, distance: number) => void
  index: (target: number) => number
  cue: (kind: CombatCue, x: number, y: number) => void
  blast: (point: Point, radius: number) => void
  timers: ReturnType<typeof createConditions>['timers']
}

// Combat resolves in the victim's district. Movement and recovery timers stay with the attacker.
export type BorderGuard = Pick<Field, 'tick' | 'timers' | 'friendly'> & {
  owner: number, radius: number, facing: number, offset: Point
}

type Fuse = { target: number, links: number }
type Explosion = Point & { power: Attack, player: boolean, fuse?: Fuse }

// Handles survive the dense troop array's slot swaps. A defender keeps its objective index until death.
export function createSpecialists(field: Field) {
  const { trained, point, sizeOf, visible, nearby, cue, timers } = field
  const explosions: Explosion[] = []
  const detonating = new Map<number, Fuse>()

  function trigger(owner: number, from: Point, target: number, links: number) {
    detonating.set(owner, { target, links })
    field.hit(owner, 2 * field.health(owner), from, 'blast', undefined, true)
    detonating.delete(owner)
  }

  function gallop(owner: number, x: number, y: number) {
    const run = timers.runs.get(owner)
    if (!run || run.tick + 1 !== field.tick) timers.runs.set(owner, { x, y, tick: field.tick })
    else run.tick = field.tick
  }

  function charging(owner: number, x: number, y: number, dx: number, dy: number, windup: number, source?: BorderGuard): boolean {
    const { timers, tick } = source ?? field
    const run = timers.runs.get(owner)
    if (!run || tick - run.tick > windup + 1) return false
    const rx = x + (source?.offset.x ?? 0) - run.x, ry = y + (source?.offset.y ?? 0) - run.y
    return dx * rx + dy * ry >= 28 && Math.abs(dx * ry - dy * rx) <= 10
  }

  function charge(owner: number, target: number, from: Point, facing: number, power: Extract<Power, { shape: 'single' }>, source?: BorderGuard) {
    const upgraded = source?.friendly ?? (owner < 0)
    const dx = Math.cos(facing), dy = Math.sin(facing)
    const ready = charging(owner, from.x, from.y, dx, dy, power.impactTick, source)
    const { runs } = source?.timers ?? timers
    runs.delete(owner)
    if (!ready || !field.body(target)) return power
    cue('rush', from.x, from.y)
    const strike = { ...power, damage: power.damage * (upgraded && trained('humans.fast.chargeDamage') ? 5 : 2) }
    const pierce = upgraded && trained('humans.fast.pierce')
    const trample = upgraded && trained('humans.fast.knockback')
    const reach = pierce ? 54 : 32
    for (const other of nearby(!source && owner >= 0, from, trample ? 54 : reach)) {
      if (other === field.wizard || field.airborne(other)) continue
      const p = point(other)
      if (!p) continue
      const ox = p.x - from.x, oy = p.y - from.y
      const side = dx * oy - dy * ox
      const radius = sizeOf(other)
      const width = Math.abs(side) - radius
      if (dx * ox + dy * oy <= 0 || width > (trample ? 16 : 5) || !visible(from, p.x, p.y)) continue
      const { armor } = field.body(other)!
      if (other !== target && (pierce || armor === 0) && width <= 5 && ox * ox + oy * oy <= (reach + radius) ** 2) {
        field.hit(other, Math.ceil(resolveDamage(strike, armor) / 2), from, 'melee', role.knight)
      }
      if (trample && armor === 0 && radius <= 9 && field.health(other)) {
        const sign = side < 0 ? -1 : 1
        field.knockBack(other, { x: p.x + sign * dy, y: p.y - sign * dx }, 32)
      }
    }
    return strike
  }

  function swing(owner: number, target: number, from: Point, facing: number, power: Extract<Power, { shape: 'single' }>, source?: BorderGuard) {
    const heavy = (source?.friendly ?? (owner < 0)) && trained('demons.infantry.sweep')
    const dx = Math.cos(facing), dy = Math.sin(facing)
    const reach = (source?.radius ?? sizeOf(owner)) + power.trigger + 5
    for (const other of nearby(!source && owner >= 0, from, reach)) {
      if (other === target || other === field.wizard || field.airborne(other)) continue
      const p = point(other)
      if (!p) continue
      const ox = p.x - from.x, oy = p.y - from.y
      const forward = dx * ox + dy * oy
      if (forward <= 0 || Math.abs(dx * oy - dy * ox) > forward * (heavy ? 2 : 1)) continue
      const { armor } = field.body(other)!
      if ((!heavy && armor > 0) || !visible(from, p.x, p.y)) continue
      const damage = resolveDamage(power, armor, role.crusher, heavy ? field.upgrades : undefined)
      field.hit(other, Math.round(damage / 2), from, 'melee', role.crusher)
      if (heavy && field.health(other)) {
        timers.marked.set(other, field.tick + 36)
        cue('expose', p.x, p.y)
      }
    }
  }

  function abduct(target: number, contact: Point) {
    // A lethal dive can still snatch a soldier standing beside its victim.
    if (!point(target)) {
      const neighbor = nearby(false, contact, 24).find(k => {
        const p = point(k)
        return p && sizeOf(k) <= 9 && !field.airborne(k) && !timers.lifted.has(k) && visible(contact, p.x, p.y)
      })
      if (neighbor === undefined) return
      target = neighbor
    }
    if (sizeOf(target) > 9 || field.airborne(target) || timers.lifted.has(target)) return
    const start = point(target)!
    let landing = start, best = Infinity
    for (const other of nearby(false, start, 56)) {
      if (other === target || field.airborne(other) || timers.lifted.has(other)) continue
      const p = point(other)
      if (!p) continue
      const d = (p.x - start.x) ** 2 + (p.y - start.y) ** 2
      if (d >= best || !visible(start, p.x, p.y)) continue
      best = d
      landing = p
    }
    const until = field.tick + 21
    timers.lifted.set(target, { x: landing.x, y: landing.y, until })
    timers.stopped.set(target, Math.max(until, timers.stopped.get(target) ?? 0))
  }

  function fan(owner: number, target: number, from: Point, facing: number, bow: Bow, source?: BorderGuard) {
    const upgraded = source?.friendly ?? (owner < 0)
    const radius = source?.radius ?? sizeOf(owner)
    let count = 2 + (upgraded ? trained('demons.archer.spines') * 2 : 0)
    const dx = Math.cos(facing), dy = Math.sin(facing)
    for (const other of nearby(!source && owner >= 0, from, bow.trigger + radius)) {
      if (other === target) continue
      const p = point(other)
      if (!p) continue
      const x = p.x - from.x, y = p.y - from.y
      const distance = Math.hypot(x, y)
      if (distance - radius - sizeOf(other) < bow.minRange || dx * x + dy * y < .82 * distance
        || !field.airborne(other) && !visible(from, p.x, p.y)) continue
      field.shoot(upgraded ? faction.player : faction.enemy, bow, from, other, p)
      if (!--count) break
    }
  }

  function medicate(owner: number, exclude: number, from: Point, power: Extract<Power, { shape: 'heal' }>, pulse: boolean) {
    for (const other of nearby(true, from, power.trigger)) {
      if (other === owner || other === exclude || other === field.wizard) continue
      const p = point(other)
      if (!p || field.health(other) >= field.body(other)!.maxHp || !visible(from, p.x, p.y)) continue
      field.heal(other, power.amount)
      if (!pulse) break
    }
  }

  function devour(owner: number, from: Point, facing: number, power: Extract<Power, { shape: 'forwardCircle' }>, source?: BorderGuard) {
    const upgraded = source?.friendly ?? (owner < 0)
    const { timers, tick } = source ?? field
    const center = guardStrike({ ...from, facing }, power)
    const belly = timers.meals.get(owner) ?? { count: 0, ready: 0 }
    const capacity = upgraded && trained('demons.medic.capacity') ? 6 : 3
    let bites = upgraded && trained('demons.medic.swallow') ? 3 : 1
    for (const target of nearby(!source && owner >= 0, center, power.areaRadius)) {
      if (target === field.wizard || field.airborne(target) || sizeOf(target) > 6) continue
      const p = point(target)
      if (!p || !visible(from, p.x, p.y)) continue
      field.hit(target, 2 * field.health(target), from, 'melee', role.maw, true)
      if (field.health(target)) continue
      cue('disrupt', p.x, p.y)
      belly.count++
      timers.meals.set(owner, belly)
      if (belly.count >= capacity) {
        belly.ready = tick + (upgraded && trained('demons.medic.feast') ? 75 : 120)
        timers.stopped.set(owner, belly.ready)
        break
      }
      if (!--bites) break
    }
  }

  function release(owner: number, kind: number, target: number, from: Point, facing: number, power: Power, source?: BorderGuard): Power | undefined {
    if (kind === role.maw && power.shape === 'forwardCircle') devour(owner, from, facing, power, source)
    if (kind === role.spinecaster && power.shape === 'arrow') fan(owner, target, from, facing, power, source)
    if (owner < 0 && power.shape === 'heal' && trained('humans.medic.secondAlly')) medicate(owner, target, from, power, false)
    if (power.shape !== 'single') return power
    if (kind === role.knight) return charge(owner, target, from, facing, power, source)
    if (kind === role.demolition) {
      trigger(owner, from, target, owner < 0 && trained('demons.engineer.ignite') ? 5 : 0)
      return
    }
    if (!field.body(target)) return power
    if (kind === role.crusher) swing(owner, target, from, facing, power, source)
    if (kind === role.harpy && (source?.friendly ?? (owner < 0))) {
      const { dives } = source?.timers ?? timers
      const first = (dives.get(owner) ?? 0) >= (source ?? field).tick
      dives.delete(owner)
      if (first && trained('demons.flier.firstHit')) return { ...power, damage: power.damage * 3 }
    }
    return power
  }

  function borderAttack(source: BorderGuard, kind: number, target: number, from: Point, attack: Attack) {
    if (kind === role.demolition) {
      const radius = source.friendly && trained('demons.engineer.blastRadius') ? 48 : 25
      field.blast(from, radius)
      for (const other of nearby(false, from, radius)) {
        const p = point(other)
        if (!p || field.airborne(other) || !visible(from, p.x, p.y)) continue
        const damage = target === other ? resolveDamage(attack, field.damageTarget(other)) : demolitionTroopSplash(attack.damage)
        field.hit(other, damage, from, 'blast', role.demolition)
      }
      return
    }
    const power = release(source.owner, kind, target, from, source.facing, attack, source)
    if (!power || power.shape !== 'forwardCircle') return power
    const attacker = kind === role.judge || kind === role.lord ? kind : role.maw
    const center = attacker === role.maw ? guardStrike({ ...from, facing: source.facing }, power) : point(target)
    if (!center) return
    for (const other of nearby(false, center, power.areaRadius)) {
      const p = point(other)
      if (!p || field.airborne(other) || !visible(from, p.x, p.y)) continue
      field.hit(other, resolveDamage(power, field.damageTarget(other)), from, 'melee', attacker)
    }
  }

  function death(owner: number, kind: number, x: number, y: number, power: Power) {
    if (kind === role.demolition && power.shape === 'single') {
      explosions.push({ x, y, power, player: owner < 0, fuse: detonating.get(owner) })
    } else if (owner < 0 && power.shape === 'heal' && trained('humans.medic.deathPulse')) {
      medicate(owner, owner, { x, y }, power, true)
    }
  }

  function scatter(impact: Point, direct: number, damage: number) {
    if (!trained('humans.flier.fragments')) return
    for (const [k, site] of field.buildings.entries()) {
      if (k === direct || (site.x - impact.x) ** 2 + (site.y - impact.y) ** 2 > (46 + sizeOf(k)) ** 2 || !field.health(k)) continue
      field.hit(k, Math.ceil(damage * .35), impact, 'blast', role.catapult, true)
    }
  }

  function chain(from: Point, radius: number, links: number) {
    for (const owner of nearby(true, from, radius)) {
      const target = field.fuseTarget(owner)
      if (target === undefined || target < 0) continue
      const { x, y } = point(owner)!
      const goal = field.aimAt(target, x, y)
      if (!goal || (goal.x - x) ** 2 + (goal.y - y) ** 2 > (radius + sizeOf(target)) ** 2 || !visible(from, x, y)) continue
      trigger(owner, from, target, links - 1)
      break
    }
  }

  // Delay splash until after slot compaction. A blast can kill a second Demolition Demon.
  function detonate() {
    for (const burst of explosions) {
      const { x, y, power, fuse, player } = burst
      const { damage } = power
      const target = fuse?.target
      const radius = player && trained('demons.engineer.blastRadius') ? 48 : 25
      field.blast(burst, radius)
      if (player) {
        if (target !== undefined && field.health(target)) {
          const direct = resolveDamage(power, field.damageTarget(target), role.demolition, field.upgrades)
          field.hit(target, direct, burst, 'blast', role.demolition)
        }
        for (const [k, site] of field.buildings.entries()) {
          if (!field.health(k) || (site.x - x) ** 2 + (site.y - y) ** 2 > (radius + sizeOf(k)) ** 2) continue
          if (target !== k) field.hit(k, Math.ceil(damage * (target === undefined ? .12 : .5)), burst, 'blast', role.demolition)
        }
        if (fuse?.links) chain(burst, radius, fuse.links)
      }
      for (const other of nearby(!player, burst, radius)) {
        const p = point(other)
        if (!p || field.airborne(other) || !visible(burst, p.x, p.y)) continue
        const hit = target === undefined ? Math.round(damage * .1)
          : target === other ? resolveDamage(power, field.damageTarget(other)) : demolitionTroopSplash(damage)
        field.hit(other, hit, burst, 'blast', role.demolition)
      }
    }
    explosions.length = 0
  }

  function advance() {
    const tick = field.tick
    for (const [target, until] of timers.poisoned) {
      if (tick >= until) timers.poisoned.delete(target)
      if (tick % 12 !== 0) continue
      const victim = point(target)
      if (!victim) continue
      cue('poison', victim.x, victim.y)
      field.hit(target, 4, victim, 'arrow', role.spinecaster, true)
    }
    for (const [target, lift] of timers.lifted) {
      const goal = point(target)
      if (tick < (typeof lift === 'number' ? lift : lift.until)) {
        if (goal && typeof lift !== 'number') {
          const dx = lift.x - goal.x, dy = lift.y - goal.y
          if (dx || dy) field.knockBack(target, { x: goal.x - dx, y: goal.y - dy }, Math.min(2, Math.hypot(dx, dy)))
        }
        continue
      }
      timers.lifted.delete(target)
      if (!goal) continue
      if (typeof lift !== 'number') {
        cue('disrupt', goal.x, goal.y)
        for (const other of nearby(false, goal, 28)) {
          const p = point(other)
          if (p && other !== target && !field.airborne(other) && visible(goal, p.x, p.y)) {
            field.hit(other, 56, goal, 'melee', role.harpy, true)
          }
        }
      }
      field.hit(target, 36, goal, 'melee', role.harpy, true)
    }
    for (const [target, belly] of timers.meals) {
      if (!belly.ready || tick < belly.ready) continue
      if ((target < 0 || field.friendly) && trained('demons.medic.feast') && point(target)) field.heal(target, 60 * belly.count)
      timers.meals.delete(target)
    }
  }

  function snapshot(): Pick<GameSnapshot, 'meals' | 'lifted'> {
    if (!timers.meals.size && !timers.lifted.size) return {}
    const meals = Array.from(timers.meals, ([target, belly]) => ({ target: field.index(target), count: belly.count, full: !!belly.ready }))
    const lifted = Array.from(timers.lifted, ([target, lift]) => {
      const until = typeof lift === 'number' ? lift : lift.until
      return { index: field.index(target), height: 35 * Math.sin(Math.PI * (until - field.tick) / 21) }
    })
    return { meals, lifted }
  }

  return { release, borderAttack, death, scatter, gallop, charging, advance, detonate, snapshot, abduct }
}
