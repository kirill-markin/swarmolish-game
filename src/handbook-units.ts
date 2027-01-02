import type { BattleUnit } from './content/creatures.ts'
import { bodyClass } from './content/matchups.ts'
import type { Race } from './content/races.ts'
import type { Ranks } from './content/training.ts'
import { canAttack, unitFor, type UnitSlot } from './content/units.ts'
import { contextualDamageRows, type Row } from './handbook-damage.ts'
import * as text from './locale/en/handbook.ts'
import * as facts from './locale/en/handbook-facts.ts'
import { stepMs } from './world-core.ts'

export type UnitEntry = Readonly<{
  id: UnitSlot
  race: Race
  side: 'player' | 'settlement'
  stats: Pick<BattleUnit, 'body' | 'movement' | 'powers'>
  onHomeland?: boolean
  hp?: number
  airborne?: boolean
}>

export const interval = (ticks: number) => text.seconds(ticks * stepMs / 1000)
const speed = (perTick: number) => text.speed(perTick * 1000 / stepMs)

export function unitFacts(entry: UnitEntry, upgrades: Ranks) {
  const { id, race, side, stats, hp, airborne } = entry
  const base = unitFor(race, id)
  const compare = (start: string, actual: string, tip: string) => start === actual ? tip
    : facts.comparison(tip, text.comparison(start, actual, side))
  const max = stats.body.maxHp
  const statsRows: Row[] = [
    ['health', hp === undefined ? text.maxHP : text.hp, hp === undefined ? text.number(max) : text.durability(hp, max),
      compare(text.number(base.body.maxHp), text.number(max), hp === undefined ? facts.maxHealthTip : facts.hpTip)],
  ]
  const rows: Row[] = []
  for (const [index, power] of stats.powers.entries()) {
    const original = base.powers[index] ?? power
    const heal = power.shape === 'heal'
    if (stats.powers.length > 1) statsRows.push(['star', text.power(index + 1), heal ? text.heal
      : power.shape === 'arrow' ? text.shot : power.shape === 'forwardCircle' ? text.sweep : text.strike])
    if (heal) {
      statsRows.push(['heal', text.heal, text.health(power.amount),
        compare(text.health(original.shape === 'heal' ? original.amount : 0), text.health(power.amount), facts.healingTip)])
      rows.push(['sword', text.damage, text.none, facts.healingTip, 'no'])
    } else {
      const shot = power.shape === 'arrow', sweep = power.shape === 'forwardCircle'
      statsRows.push([shot ? 'bow' : sweep ? 'sweep' : 'sword', shot ? text.shot : sweep ? text.sweep : text.strike,
        text.number(power.damage), compare(text.number(original.shape === 'heal' ? 0 : original.damage), text.number(power.damage), facts.perHit)])
      if (side === 'player' && power.shape === 'single' && power.wallDamage > 0) {
        rows.push(['wall', text.nominalWallDamage, text.number(power.wallDamage),
          compare(text.number(original.shape === 'single' ? original.wallDamage : 0), text.number(power.wallDamage), facts.wallTip)])
      }
      if (shot) rows.push(['range', text.minimumRange, text.distance(power.minRange)])
      if (sweep && base.art !== 'legendary') rows.push(['radius', text.sweepRadius, text.distance(power.areaRadius),
        compare(text.distance(original.shape === 'forwardCircle' ? original.areaRadius : 0), text.distance(power.areaRadius), text.sweepRadius)])
    }
    statsRows.push(
      ['range', facts.reach, text.distance(power.trigger), compare(text.distance(original.trigger), text.distance(power.trigger), facts.reachTip)],
      ['time', facts.every, interval(power.ticks), compare(interval(original.ticks), interval(power.ticks), heal ? facts.healGap : facts.attackGap)],
    )
  }
  if (stats.movement.kind === 'flight' && airborne !== undefined) {
    rows.unshift([airborne ? 'air' : 'ground', text.position, airborne ? text.airborne : text.onTheGround])
  }
  const armored = bodyClass(stats.body) === 'armored'
  rows.push(
    [armored ? 'armor' : 'light', text.bodyClass, armored ? facts.armor : text.light, armored ? facts.armorTip : facts.lightTip],
    ['speed', text.movement, text.movementSpeed(stats.movement.kind, speed(stats.body.speed)),
      compare(speed(base.body.speed), speed(stats.body.speed), facts.speedTip)],
    ['terrain', text.nativeTerrain, text.terrainName(race, entry.onHomeland)],
    ['shield', text.terrainBonus, canAttack(stats.powers) ? text.terrainCombat : text.terrainProtection],
  )
  if (side === 'player') {
    if (base.deathCooldownTicks) rows.push(['time', text.slotRecovery, interval(base.deathCooldownTicks)])
    else rows.push(['time', text.summonCooldown, base.spawnCooldownTicks ? interval(base.spawnCooldownTicks) : text.none])
  }
  return { statsRows, hits: contextualDamageRows(entry, upgrades), rows }
}
