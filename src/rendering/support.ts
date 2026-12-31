import type { StagingView } from './frame.ts'
import { reserveTrainingTicks } from '../content/buildings.ts'
import { faction, type SettlementUnit } from '../content/creatures.ts'
import { unitFor } from '../content/units.ts'
import { producerAt, unitElevation, type GameSnapshot, type Level, type Point } from '../world.ts'
import { drawResidents, type DrawResident } from './residents.ts'
import { unitTop } from './unit-sheet.ts'
import { fieldHeight } from './unit-effects.ts'
import type { Site as ProjectedSite } from './site-art.ts'
import type { BattleBar } from './combat-labels.ts'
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
  if (!sites.length) return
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
    const post = reserveFor < towers.length ? towers[reserveFor] : sites[reserveFor - towers.length]
    const spec = producerAt(battlefield, reserveFor)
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
  now: GameSnapshot, sites: readonly ProjectedSite[], defenders: readonly Defender[],
  barUntil: readonly number[], bars: BattleBar[], inspected: number | undefined, lifted: ReadonlyMap<number, number> | undefined,
) {
  const { guards, hp, tick } = now
  for (const { x, barTop, index, maxHp, artRadius } of sites) {
    if (!hp[index] || tick >= barUntil[index] && inspected !== index) continue
    bars.push({ kind: 'building', x, bottom: barTop + 8, fraction: hp[index] / maxHp, team: faction.enemy, radius: artRadius })
  }
  for (let i = 0; i < guards.length; i++) {
    const guard = guards[i]
    if (!guard.hp || tick >= (guard.hurtUntil ?? 0)) continue
    const { x, y, creature } = defenders[i]
    if (guard.hp >= creature.body.maxHp) continue
    const art = creature.art ?? unitFor(creature.race, creature.id).art
    const height = fieldHeight(creature.race, art)
    const lift = lifted?.get(i) ?? 0
    const bottom = y - unitElevation(creature.movement, guard.airborne) - lift - unitTop(height)
    bars.push({ kind: 'unit', x, bottom, fraction: guard.hp / creature.body.maxHp, team: creature.faction, poseHeight: height })
  }
}
