import { armyRaces, armySlot, armyUnitFor, unitCatalogs, type Power, type PowerList, type UnitDefinition, type UnitSlot } from './content/units.ts'
import type { Spell } from './content/spell-ids.ts'
import { rank, type Ranks } from './content/training.ts'
import type { Upgrade } from './content/training-ids.ts'
import type { Location } from './generation/campaign.ts'
import { conquestPoints, kingdomBonuses, kingdomDamage, kingdomHealth, kingdomLimit, type CaptureMethod, type Town } from './kingdom-army.ts'

export { spellIds, type Spell } from './content/spell-ids.ts'
export type { Upgrade, Ranks }

const kingdomMagic = {
  raiseSettlement: 82014, transfiguration: 82015, teleport: 82016, greatArchitect: 82017,
  reconstruction: 82018, prosperity: 82019, capital: 82020, metropolis: 82021, returnHome: 82022,
  greaterInfluence: 82023, arcaneTowers: 82024, royalRoads: 82025, borderlands: 82026,
  omnipresence: 82027, instantTransfiguration: 82028, alliance: 82029, militaryEmpire: 82030,
  blessedLands: 82031, divineConquest: 82032, secondLife: 82033, empireOfMagic: 82034,
} as const
export const abilityIds = {
  wideBrush: 82001, magicalPresence: 82002, vitality: 82003, regeneration: 82004, sappers: 6360,
  magicReserve: 82006, soulHarvest: 82007, bloodSacrifice: 82008, spellEcho: 82009, phoenix: 82010,
  magicalPresenceII: 82011, wideBrushII: 82012, wideBrushIII: 82013, ...kingdomMagic,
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

export type Bonuses = ReturnType<typeof kingdomBonuses>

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
  const bonuses = towns?.length ? kingdomBonuses(towns, learned) : undefined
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
  return kingdomLimit(limits[rank - 1], bonuses?.[spec.race].limit ?? 0)
}

export function trainedLimits(spec: UnitDefinition, bonuses: Bonuses | undefined) {
  return spec.summonLimits?.map((_, i) => summonLimit(spec, i + 1, bonuses)!)
}

export function trainUnit<T extends Pick<UnitDefinition, 'art' | 'body' | 'powers' | 'race' | 'trained'>>(spec: T, ranks: Ranks | undefined, bonuses?: Bonuses): T {
  const { trained, body, race, art } = spec
  const bonus = bonuses?.[race]
  if ((!trained || !ranks) && !bonus?.health) return spec
  const value = (stat: keyof NonNullable<UnitDefinition['trained']>, base: number) =>
    trained?.[stat] !== undefined && rank(ranks, `${race}.${art}.${stat}`) ? trained[stat] : base
  function trainPower(power: Power): Power {
    const trigger = value('range', value('fragments', power.trigger))
    if (power.shape === 'heal') {
      return { ...power, trigger, amount: kingdomHealth(value('healing', power.amount), bonus?.health ?? 0) }
    }
    const damage = kingdomDamage(value('damage', power.damage), bonus?.damage ?? 0)
    return power.shape === 'arrow' ? { ...power, trigger, damage }
      : { ...power, trigger, damage, wallDamage: kingdomDamage(power.wallDamage, bonus?.damage ?? 0) }
  }
  const [first, ...others] = spec.powers
  const powers: PowerList = [trainPower(first), ...others.map(trainPower)]
  return { ...spec, body: { ...body, maxHp: kingdomHealth(value('health', body.maxHp), bonus?.health ?? 0) }, powers }
}

export const bonusCapture = 5

export function capturePoints(difficulty: number, ordinal: number, towns: readonly Town[], method: CaptureMethod) {
  return conquestPoints(difficulty, towns, method) + Number(ordinal === bonusCapture)
}

export function victoryPoints(site: Location, owned: ReadonlyMap<number, Location>, towns?: readonly Town[], method?: CaptureMethod): number {
  if (owned.has(site.id)) return 0
  return capturePoints(site.difficulty, owned.size + 1, towns ?? [], method ?? 'assault')
}

export function rewardKey(reward: Reward): string {
  return reward.kind === 'unit' ? `unit-${reward.troop}` : reward.id
}

export function analyticsReward(reward: Reward): string {
  return reward.kind === 'unit' ? `unit-${armyUnitFor(reward.troop).contentId}` : reward.id
}

export function adjustDebugPoints(points: number, delta: number): number {
  return Math.max(0, points + delta)
}
