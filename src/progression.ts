import type { Race } from './content/races.ts'
import { actionFrame, armyRaces, armySlot, unitCatalogs, type Power, type PowerList, type UnitDefinition, type UnitSlot } from './content/units.ts'
import type { Spell } from './content/spells.ts'
import { rank, type Ranks } from './content/training.ts'
import type { Upgrade } from './content/training-ids.ts'
import type { Location } from './generation/campaign.ts'
import { conquestPoints, kingdomBonuses, kingdomHealth, kingdomLimit, type Town } from './kingdom.ts'

export { spellIds, type Spell } from './content/spells.ts'
export type { Upgrade, Ranks }

const kingdomMagic = { raiseSettlement: 82012, transfiguration: 82013, teleport: 82014 } as const
export const abilityIds = {
  wideBrush: 82001, magicalPresence: 82002, vitality: 82003, regeneration: 82004, sappers: 6360,
  magicReserve: 82006, soulHarvest: 82007, bloodSacrifice: 82008, spellEcho: 82009, phoenix: 82010,
  magicalPresenceII: 82011, ...kingdomMagic,
} as const
export type Ability = keyof typeof abilityIds
export type Passive = Exclude<Ability, keyof typeof kingdomMagic>

export function isKingdomMagic(id: Ability): id is keyof typeof kingdomMagic {
  return Object.hasOwn(kingdomMagic, id)
}

export type Reward =
  | { kind: 'unit', troop: UnitSlot }
  | { kind: 'ability', id: Ability }
  | { kind: 'training', id: Upgrade }
  | { kind: 'spell', id: Spell }
export type Rewards = readonly Reward[]
export const openingMilestones = { unspent: 0, started: 1, expeditionAvailable: 2 } as const
export type OpeningMilestone = typeof openingMilestones[keyof typeof openingMilestones]
export const impReward = { kind: 'unit', troop: armySlot('demons', unitCatalogs.demons.opening.starter) } as const

export function starterSlot(rewards: Rewards): UnitSlot {
  const starter = rewards[0]
  if (starter?.kind !== 'unit') throw new RangeError('The first reward must be the starting unit.')
  return starter.troop
}

export type Bonuses = Readonly<Record<Race, number>>

export function armyFor(rewards: Rewards, towns?: readonly Town[]) {
  const starter = starterSlot(rewards)
  const unitRanks: Partial<Record<UnitSlot, number>> = {}
  const learned = new Set<Ability>()
  const spells = new Set<Spell>()
  const upgrades: Partial<Record<string, number>> = {}
  for (const reward of rewards) {
    if (reward.kind === 'unit') unitRanks[reward.troop] = 1
    else if (reward.kind === 'ability') learned.add(reward.id)
    else if (reward.kind === 'spell') spells.add(reward.id)
    else {
      const split = reward.id.lastIndexOf('.')
      const key = reward.id.slice(0, split)
      upgrades[key] = Math.max(rank(upgrades, key), Number(reward.id.slice(split + 1)))
    }
  }
  const roster: UnitSlot[] = [starter]
  for (const race of armyRaces) {
    for (const { slot, art } of unitCatalogs[race].order) {
      const id = armySlot(race, slot)
      if (!unitRanks[id]) continue
      unitRanks[id] += rank(upgrades, `${race}.${art}.limit`)
      if (id !== starter) roster.push(id)
    }
  }
  const bonuses = towns?.length ? kingdomBonuses(towns) : undefined
  return { roster, unitRanks, abilities: learned, upgrades, spells, bonuses }
}

export type TreeNode = Readonly<{
  reward: Reward
  cost: number
  rank: number
  available: boolean
  children: readonly TreeNode[]
}>

export function summonLimit(spec: UnitDefinition, rank: number, bonuses: Bonuses | undefined) {
  const limits = spec.summonLimits
  if (!limits || limits.length === 1) return limits?.[0]
  return kingdomLimit(limits[rank - 1], bonuses?.[spec.race] ?? 0)
}

export function trainedLimits(spec: UnitDefinition, bonuses: Bonuses | undefined) {
  return spec.summonLimits?.map((_, i) => summonLimit(spec, i + 1, bonuses)!)
}

export function trainUnit<T extends Pick<UnitDefinition, 'art' | 'body' | 'powers' | 'race'>>(spec: T, ranks: Ranks | undefined, bonuses?: Bonuses): T {
  if (!ranks && !bonuses) return spec
  const stat = (name: string) => rank(ranks, `${spec.race}.${spec.art}.${name}`)
  const damage = stat('damage')
  const reach = 1 + .1 * stat('range')
  const reload = 1 - .1 * stat('firingRate')
  function trainPower(power: Power): Power {
    const trigger = Math.round(power.trigger * reach)
    if (power.shape === 'heal') return { ...power, trigger, amount: Math.round(power.amount * (1 + .2 * stat('healing'))) }
    const ticks = Math.max(Math.round(power.ticks * reload), actionFrame(power) + 1)
    const hit = spec.art === 'worker' ? power.damage + damage : Math.round(power.damage * (1 + .15 * damage))
    const attack = { ...power, trigger, ticks, damage: hit }
    return attack.shape === 'single' ? { ...attack, wallDamage: Math.round(attack.wallDamage * (1 + .15 * damage)) } : attack
  }
  const [first, ...others] = spec.powers
  const powers: PowerList = [trainPower(first), ...others.map(trainPower)]
  const { body } = spec
  const maxHp = kingdomHealth(Math.round(body.maxHp * (1 + .15 * stat('health'))), bonuses?.[spec.race] ?? 0)
  return {
    ...spec,
    body: { ...body, speed: body.speed * (1 + .08 * stat('speed')), maxHp },
    powers,
  }
}

export const bonusCapture = 5

export function victoryPoints(site: Location, owned: ReadonlyMap<number, Location>, towns?: readonly Town[]): number {
  if (owned.has(site.id)) return 0
  if (!site.difficulty) throw new RangeError('Rate the settlement before awarding capture points.')
  const base = conquestPoints(site.difficulty, towns ?? [])
  return owned.size + 1 === bonusCapture ? base + 1 : base
}

export function rewardKey(reward: Reward): string {
  return reward.kind === 'unit' ? `unit-${reward.troop}` : reward.id
}

export function adjustDebugPoints(points: number, delta: number): number {
  return Math.max(0, points + delta)
}
