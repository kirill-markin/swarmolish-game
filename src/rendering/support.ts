import type { StagingView } from './frame.ts'
import { reserveTrainingTicks } from '../content/buildings.ts'
import type { SettlementUnit } from '../content/creatures.ts'
import { canAttack } from '../content/units.ts'
import { repairInterval, supportingTower } from '../simulation/support.ts'
import { towerSpec, type GameSnapshot, type Level, type Point } from '../world.ts'
import { drawResidents, type DrawResident } from './residents.ts'
import { arrival, meterTile, type Badge } from './sheet.ts'

type Defender = Point & { creature: SettlementUnit, buff?: Badge }
type Site = Point & { index: number, barTop: number }

export function drawSupport(
  battlefield: Level, now: GameSnapshot,
  sites: readonly Site[], towers: readonly Site[], defenders: readonly Defender[], reducedMotion: boolean,
  sprite: (x: number, y: number, u: number, v: number, w: number, h: number) => void,
  emblem: (x: number, y: number, kind: Badge) => void,
  view: StagingView, old: GameSnapshot, alpha: number, resident: DrawResident,
) {
  drawResidents(view, old, now, alpha, reducedMotion, resident)
  if (!towers.length) return
  const { guards, hp, tick, repairs, heals, training } = now

  function flight(from: Point, to: Point, kind: Badge, age: number) {
    if (age >= 24) return
    const t = age / 24
    const lift = reducedMotion ? 0 : Math.round(22 * t)
    emblem(from.x, from.y - 41 - lift, kind)
    emblem(to.x, to.y - 41 - lift, kind)
    if (reducedMotion) return
    emblem(Math.round(from.x + (to.x - from.x) * t), Math.round(from.y + (to.y - from.y) * t - 26 * Math.sin(Math.PI * t)) - 41, kind)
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
    const { u, v, width } = meterTile
    const top = post.barTop - 14
    emblem(post.x - 20, top, 'barracks')
    sprite(post.x - 9, top - 3, u, v, width + 2, 6)
    const fill = Math.round(width * (1 - Math.max(0, training[i]) / duration))
    if (fill) sprite(post.x - 8, top - 2, u, v + 7, fill, 4)
  }
  for (const { hospital, guard, tick: start } of heals) {
    if (hp[towers[hospital].index] && guards[guard]?.hp && guards[guard].spawnedAt <= start) flight(towers[hospital], defenders[guard], 'hospital', tick - start)
  }
  for (let i = 0; i < guards.length; i++) {
    if (!guards[i].hp) continue
    const defender = defenders[i]
    defender.buff = undefined
    if (!canAttack(defender.creature.powers)) continue
    const arsenal = supportingTower(battlefield, hp, 'recovery', guards[i], j => towerSpec(battlefield.race, battlefield.towers[j]).tactic !== 'charge')
    const support = arsenal ?? supportingTower(battlefield, hp, 'attack', guards[i])
    if (!support) continue
    defender.buff = arsenal ? 'arsenal' : 'barracks'
    if (tick >= repairInterval) flight(towers[support.index], defender, defender.buff, tick % repairInterval)
  }
  for (const { workshop, target, tick: start } of repairs) {
    if (hp[towers[workshop].index] && hp[target]) flight(towers[workshop], sites[target], 'workshop', tick - start)
  }
}
