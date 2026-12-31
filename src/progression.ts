import { actionFrame, armyRaces, armySlot, armyUnit, unitCatalogs, type Power, type PowerList, type UnitCatalog, type UnitDefinition, type UnitSlot } from './content/units.ts'
import type { Race } from './content/races.ts'
import type { Location } from './generation/campaign.ts'

export const maxRank = 5
export const upgradeCost = 1
const capturePoints = 1
export const swingTicks = (ticks: number, rank: number) => ticks - 2 * rank
export const shotTicks = (ticks: number, rank: number) => ticks - 4 * rank
export const rangeBonus = (rank: number) => 8 * rank
export const marchBonus = (rank: number) => 8 * rank
export const blockPercent = (rank: number) => 10 * rank

// Content IDs stay with the purchase across renames and prerequisite changes.
export const upgradeIds = {
  swords: 52603,
  shields: 40183,
  volley: 24718,
  longbows: 57092,
  march: 7816,
}

export type Upgrade = keyof typeof upgradeIds
export type Ranks = Readonly<Record<Upgrade, number>>
export const baseRanks: Ranks = { swords: 0, shields: 0, volley: 0, longbows: 0, march: 0 }

export const abilityIds = {
  shieldWall: 25986,
  fireArrows: 48135,
  multishot: 15739,
  lastBlast: 32671,
  sappers: 6360,
  deadeye: 46105,
  siegecraft: 55521,
  reserves: 36287,
} as const
export type Ability = keyof typeof abilityIds
export const spellIds = {
  haste: 39246,
  aegis: 13289,
  fury: 31964,
} as const
export type Spell = keyof typeof spellIds
export { cooldown, duration } from './content/battle-rules.ts'

export type Reward =
  | { kind: 'unit', troop: UnitSlot }
  | { kind: 'ability', id: Ability }
  | { kind: 'training', id: Upgrade }
  | { kind: 'spell', id: Spell }
export type Rewards = readonly Reward[]
export const openingMilestones = { factionChoice: 0, factionLocked: 1, expeditionAvailable: 2 } as const
export type OpeningMilestone = typeof openingMilestones[keyof typeof openingMilestones]
export type Roster = readonly UnitSlot[]
type Node = Readonly<{ reward: Reward, children: readonly Node[] }>
export type ArmyPlan = Readonly<{ race: Race, catalog: UnitCatalog, roots: readonly Node[] }>

export function createArmyPlan(catalog: UnitCatalog): ArmyPlan {
  const { race, opening, order } = catalog
  function recruit(slot: UnitSlot): Node {
    const children = order.filter(spec => spec.requires === slot).map(spec => recruit(spec.slot))
    return { reward: { kind: 'unit', troop: slot }, children }
  }
  return { race, catalog, roots: [recruit(opening.starter)] }
}

export const plans = {
  humans: createArmyPlan(unitCatalogs.humans),
  demons: createArmyPlan(unitCatalogs.demons),
} satisfies Record<Race, ArmyPlan>

export function armyFor(plan: ArmyPlan, rewards: Rewards) {
  const unitRanks: Partial<Record<UnitSlot, number>> = { [plan.catalog.opening.starter]: 1 }
  const learned = new Set<Ability>()
  const spells = new Set<Spell>()
  const upgrades = { ...baseRanks }
  for (const reward of rewards) {
    if (reward.kind === 'unit') unitRanks[reward.troop] = (unitRanks[reward.troop] ?? 0) + 1
    else if (reward.kind === 'ability') learned.add(reward.id)
    else if (reward.kind === 'spell') spells.add(reward.id)
    else upgrades[reward.id]++
  }
  const roster: Roster = armyRaces[plan.race].flatMap(race => {
    const catalog = race === plan.race ? plan.catalog : unitCatalogs[race]
    return catalog.order.flatMap(({ slot }) => {
      const id = armySlot(plan.race, race, slot)
      return unitRanks[id] ? [id] : []
    })
  })
  return { playerRace: plan.race, roster, unitRanks, abilities: learned, upgrades, spells }
}

export function openingRecruited(plan: ArmyPlan, roster: Roster): boolean {
  return (['frontline', 'ranged'] as const).every(role => armyRaces[plan.race].some(race => {
    const catalog = race === plan.race ? plan.catalog : unitCatalogs[race]
    return roster.includes(armySlot(plan.race, race, catalog.opening[role]))
  }))
}

export type TreeNode = Readonly<{
  reward: Reward
  rank: number
  limit: number
  available: boolean
  children: readonly TreeNode[]
}>

export function upgradeTrees(plan: ArmyPlan, rewards: Rewards, points: number) {
  const army = armyFor(plan, rewards)
  function visit({ reward, children }: Node, unlocked: boolean): TreeNode {
    const rank = reward.kind === 'training' ? army.upgrades[reward.id]
      : reward.kind === 'unit' ? army.unitRanks[reward.troop] ?? 0
      : reward.kind === 'ability' ? Number(army.abilities.has(reward.id))
      : Number(army.spells.has(reward.id))
    let limit = reward.kind === 'training' ? maxRank : 1
    if (reward.kind === 'unit') {
      const { race, slot } = armyUnit(plan.race, reward.troop)
      const catalog = race === plan.race ? plan.catalog : unitCatalogs[race]
      limit = catalog.bySlot.get(slot)!.summonLimits?.length ?? 1
    }
    return {
      reward, rank, limit,
      available: points >= upgradeCost && (unlocked || rank > 0) && rank < limit,
      children: children.map(child => visit(child, rank > 0)),
    }
  }
  return plan.roots.map(root => visit(root, true))
}

export function trainUnit(spec: UnitDefinition, ranks: Ranks) {
  const [first] = spec.powers
  function trainPower(power: Power): Power {
    const ticks = spec.line === 'infantry' && power.shape !== 'heal' ? swingTicks(power.ticks, ranks.swords)
      : spec.line === 'ranged' && power.shape === 'arrow' ? shotTicks(power.ticks, ranks.volley) : power.ticks
    return ticks === power.ticks ? power : { ...power, ticks: Math.max(ticks, actionFrame(power) + 1) }
  }
  const trained = trainPower(first)
  const powers: PowerList = spec.powers.length > 1 ? [trained, ...spec.powers.slice(1).map(trainPower)]
    : trained === first ? spec.powers : [trained]
  const structureRangeBonus = spec.line === 'ranged' ? rangeBonus(ranks.longbows) : 0
  return {
    ...spec,
    body: { ...spec.body, speed: spec.body.speed * (1 + marchBonus(ranks.march) / 100) },
    powers,
    structureRangeBonus,
    structureRange: first.shape === 'arrow' && spec.line === 'ranged' ? first.trigger + structureRangeBonus : undefined,
  }
}

function mastered(node: TreeNode): boolean {
  return node.rank === node.limit && node.children.every(mastered)
}

const siegeRecruitId = { humans: 12834, demons: 32273 } as const

export const siegeUnlockCaptures = 5

export function siegeSpecialist(catalog: UnitCatalog): UnitDefinition | undefined {
  const entry = catalog.content.get(siegeRecruitId[catalog.race])
  return entry?.status === 'active' ? entry.unit : undefined
}

export function siegeRecruit(catalog: UnitCatalog, captures: number, rewards: Rewards): Extract<Reward, { kind: 'unit' }> | undefined {
  if (captures < siegeUnlockCaptures) return
  const spec = siegeSpecialist(catalog)
  if (!spec || rewards.some(reward => reward.kind === 'unit' && reward.troop === spec.slot)) return
  return { kind: 'unit', troop: spec.slot }
}

export function victoryPoints(site: Location, owned: ReadonlyMap<number, Location>): number {
  if (owned.has(site.id)) return 0
  return site.difficulty === 1 ? 2 * upgradeCost : capturePoints
}

export function rewardKey(reward: Reward): string {
  return reward.kind === 'unit' ? `unit-${reward.troop}` : reward.id
}

function canSelect(node: TreeNode, key: string): boolean {
  return (node.available && rewardKey(node.reward) === key) || node.children.some(child => canSelect(child, key))
}

export function adjustDebugPoints(points: number, delta: number): number {
  return Math.max(0, points + delta)
}

export function prepareArmy(
  plan: ArmyPlan, rewards: Rewards, points: number, choices: readonly Reward[], milestone?: OpeningMilestone,
) {
  const draft = [...rewards]
  const selected: Reward[] = []
  let remaining = points
  let trees = upgradeTrees(plan, draft, remaining)
  for (const reward of choices) {
    // Removing a prerequisite also removes pending upgrades that relied on it.
    const key = rewardKey(reward)
    if (selected.some(choice => rewardKey(choice) === key) || !trees.some(root => canSelect(root, key))) continue
    draft.push(reward)
    selected.push(reward)
    remaining -= upgradeCost
    trees = upgradeTrees(plan, draft, remaining)
  }
  const openingMilestone = milestone === openingMilestones.expeditionAvailable || openingRecruited(plan, armyFor(plan, draft).roster)
    ? openingMilestones.expeditionAvailable
    : draft.length || milestone === openingMilestones.factionLocked
      ? openingMilestones.factionLocked : openingMilestones.factionChoice
  return { draft, selected, remaining, trees, openingMilestone, complete: trees.every(mastered) }
}
