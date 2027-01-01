import { actionFrame, armyRaces, armySlot, unitCatalogs, type Power, type PowerList, type UnitDefinition, type UnitSlot } from './content/units.ts'
import type { Spell } from './content/spells.ts'
import { rank, type Ranks } from './content/training.ts'
import type { Upgrade } from './content/training-ids.ts'
import type { Location } from './generation/campaign.ts'

export { spellIds, type Spell } from './content/spells.ts'
export type { Upgrade, Ranks }

export const abilityIds = {
  wideBrush: 82001, magicalPresence: 82002, vitality: 82003, regeneration: 82004, sappers: 6360,
  magicReserve: 82006, soulHarvest: 82007, bloodSacrifice: 82008, spellEcho: 82009, phoenix: 82010,
  magicalPresenceII: 82011,
} as const
export type Ability = keyof typeof abilityIds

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

export function armyFor(rewards: Rewards) {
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
  return { roster, unitRanks, abilities: learned, upgrades, spells }
}

export type TreeNode = Readonly<{
  reward: Reward
  cost: number
  rank: number
  available: boolean
  children: readonly TreeNode[]
}>

export function trainUnit(spec: UnitDefinition, ranks: Ranks | undefined) {
  if (!ranks) return spec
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
  return {
    ...spec,
    body: { ...body, speed: body.speed * (1 + .08 * stat('speed')), maxHp: Math.round(body.maxHp * (1 + .15 * stat('health'))) },
    powers,
  }
}

export const bonusCapture = 5

export function victoryPoints(site: Location, owned: ReadonlyMap<number, Location>): number {
  if (owned.has(site.id)) return 0
  const base = site.difficulty === 1 ? 2 : 1
  return owned.size + 1 === bonusCapture ? base + 1 : base
}

export function rewardKey(reward: Reward): string {
  return reward.kind === 'unit' ? `unit-${reward.troop}` : reward.id
}

export function adjustDebugPoints(points: number, delta: number): number {
  return Math.max(0, points + delta)
}
