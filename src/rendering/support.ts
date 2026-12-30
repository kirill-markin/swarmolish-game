import type { StagingView } from './frame.ts'
import { reserveTrainingTicks } from '../content/buildings.ts'
import { faction, type SettlementUnit } from '../content/creatures.ts'
import { canAttack, unitFor } from '../content/units.ts'
import { supportingTower } from '../simulation/support.ts'
import { towerSpec, unitElevation, type GameSnapshot, type Level, type Point } from '../world.ts'
import { drawResidents, type DrawResident } from './residents.ts'
import { poseHeight, unitTop } from './unit-sheet.ts'
import type { Site as ProjectedSite } from './site-art.ts'
import type { BattleBar, Buff } from './combat-labels.ts'
import { arrival, type Badge } from './sheet.ts'

type Defender = Point & { creature: SettlementUnit }
type Site = Point & { index: number, barTop: number }

export function drawSupport(
  battlefield: Level, now: GameSnapshot,
  sites: readonly Site[], towers: readonly Site[], defenders: readonly Defender[], reducedMotion: boolean,
  sprite: (x: number, y: number, u: number, v: number, w: number, h: number) => void,
  emblem: (x: number, y: number, kind: Badge) => void, bars: BattleBar[],
  view: StagingView, old: GameSnapshot, alpha: number, resident: DrawResident,
) {
  drawResidents(view, old, now, alpha, reducedMotion, resident)
  if (!towers.length) return
  const { guards, hp, tick, repairs, heals, training } = now

  function flash(target: Point, kind: Badge, age: number) {
    if (age < 24) emblem(target.x, target.y - 41 - (reducedMotion ? 0 : Math.round(12 * age / 24)), kind)
  }

  for (let i = 0; i < guards.length; i++) {
    const { hp: life, spawnedAt } = guards[i]
    const { reserveFor } = battlefield.guards[guards[i].template ?? i]
    const age = tick - spawnedAt
    if (!life || !spawnedAt || reserveFor === undefined || age >= arrival.frames * 3) continue
    const { x, y } = defenders[i]
    if (!reducedMotion) {
      const u = arrival.u + Math.floor(age / 3) * arrival.size
      sprite(x - arrival.size / 2, y - 64, u, arrival.v, arrival.size, arrival.size)
    }
    emblem(x, y - 27, 'barracks')
  }
  for (let i = 0; i < training.length; i++) {
    if (!training[i]) continue
    const { reserveFor } = battlefield.guards[i]
    if (reserveFor === undefined) continue
    const post = towers[reserveFor]
    const spec = towerSpec(battlefield.race, battlefield.towers[reserveFor])
    const duration = reserveTrainingTicks(spec, battlefield.reserveTicks?.[reserveFor])
    if (!duration) continue
    bars.push({ kind: 'training', x: post.x, bottom: post.barTop + 8, fraction: 1 - Math.max(0, training[i]) / duration })
  }
  for (const { hospital, guard, tick: start } of heals) {
    if (hp[towers[hospital].index] && guards[guard]?.hp && guards[guard].spawnedAt <= start) flash(defenders[guard], 'hospital', tick - start)
  }
  for (const { workshop, target, tick: start } of repairs) {
    if (hp[towers[workshop].index] && hp[target]) flash(sites[target], 'workshop', tick - start)
  }
}

export function drawHealth(
  level: Level, now: GameSnapshot, sites: readonly ProjectedSite[], defenders: readonly Defender[],
  barUntil: readonly number[], bars: BattleBar[], inspected: number | undefined, combat: boolean,
) {
  const { guards, hp, tick, siteEffects } = now
  const source = inspected !== undefined && hp[inspected] && (sites[inspected].recipe === 'barracks'
    || siteEffects?.some(effect => effect.site === inspected && (effect.kind === 'ward' || effect.kind === 'charge')))
    ? inspected : undefined
  for (const { x, barTop, index, maxHp, artRadius, recipe } of sites) {
    const visible = tick < barUntil[index]
    if (!visible && source !== index) continue
    const buffs: Buff[] = []
    if (source === index || (combat && source === undefined)) {
      if (recipe === 'barracks') buffs.push('barracks')
      for (const effect of siteEffects ?? []) {
        if (effect.site !== index) continue
        if (effect.kind === 'ward') buffs.push('ward')
        if (effect.kind === 'charge') buffs.push('arsenal')
      }
    }
    const bottom = barTop + 8
    if (visible) bars.push({ kind: 'building', x, bottom, fraction: hp[index] / maxHp, team: faction.enemy, radius: artRadius, buffs })
    else if (buffs.length) bars.push({ kind: 'inspection', x, bottom, buffs })
  }
  for (let i = 0; i < guards.length; i++) {
    const guard = guards[i]
    if (!guard.hp) continue
    const { x, y, creature } = defenders[i]
    const visible = tick < (guard.hurtUntil ?? 0) && guard.hp < creature.body.maxHp
    if (!visible && source === undefined) continue
    const buffs: Buff[] = []
    if (source !== undefined || combat) {
      if (canAttack(creature.powers)) {
        const boost = supportingTower(level, hp, 'attack', guard)
        if (boost && (source === undefined || source === level.buildings.length + boost.index)) buffs.push('barracks')
      }
      for (const effect of siteEffects ?? []) {
        if (source !== undefined && source !== effect.site) continue
        if (effect.kind === 'ward' && effect.guard === i) buffs.push('ward')
        if (effect.kind === 'charge' && effect.guard === i) buffs.push('arsenal')
      }
    }
    if (!visible && !buffs.length) continue
    const art = creature.art ?? unitFor(creature.race, creature.id).art
    const bottom = y - unitElevation(creature.movement, guard.airborne) - unitTop(art)
    if (visible) bars.push({ kind: 'unit', x, bottom, fraction: guard.hp / creature.body.maxHp,
      team: creature.faction, poseHeight: poseHeight[art], buffs })
    else bars.push({ kind: 'inspection', x, bottom, buffs })
  }
}
