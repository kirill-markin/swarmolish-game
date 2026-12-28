import { fireArrows, lastBlast } from './content/battle-rules.ts'
import { archer, infantry } from './content/creatures.ts'
import { actionFrame, unitCatalogs, type Power, type PowerList, type UnitCatalog, type UnitDefinition, type UnitSlot } from './content/units.ts'
import type { Race } from './content/races.ts'
import type { Location } from './generation/campaign.ts'

export const maxRank = 5
export const upgradeCost = 1
const capturePoints = 1
const [sword] = infantry.attacks
const [bow] = archer.attacks
const swingTicks = (ticks: number, rank: number) => ticks - 2 * rank
const shotTicks = (ticks: number, rank: number) => ticks - 4 * rank
const rangeBonus = (rank: number) => 8 * rank
const marchBonus = (rank: number) => 8 * rank
export const blockPercent = (rank: number) => 10 * rank

// Content IDs stay with the purchase across renames and prerequisite changes.
export const upgrades = {
  swords: { contentId: 52603, name: 'Sword drill', effect: 'Infantry attack speed', value: (r: number) => `+${Math.round(100 * sword.ticks / swingTicks(sword.ticks, r) - 100)}%` },
  shields: { contentId: 40183, name: 'Iron shields', effect: 'Hits blocked by infantry', value: (r: number) => `${blockPercent(r)}%` },
  volley: { contentId: 24718, name: 'Quick draw', effect: 'Archer fire rate', value: (r: number) => `+${Math.round(100 * bow.ticks / shotTicks(bow.ticks, r) - 100)}%` },
  longbows: { contentId: 57092, name: 'Longbows', effect: 'Archer siege range', value: (r: number) => `+${rangeBonus(r)}` },
  march: { contentId: 7816, name: 'Forced march', effect: 'Army movement speed', value: (r: number) => `+${marchBonus(r)}%` },
}

export type Upgrade = keyof typeof upgrades
export type Ranks = Readonly<Record<Upgrade, number>>
export const baseRanks: Ranks = { swords: 0, shields: 0, volley: 0, longbows: 0, march: 0 }

export const abilities = {
  shieldWall: { contentId: 25986, name: 'Shield wall', effect: 'Each infantry soldier survives one lethal hit.' },
  fireArrows: {
    contentId: 48135, name: 'Fire arrows', effect: 'Arrows set keeps and towers on fire.',
    ...fireArrows,
  },
  multishot: { contentId: 15739, name: 'Multishot', effect: 'Archers shoot a second enemy in range.' },
  lastBlast: {
    contentId: 32671, name: 'Last blast', effect: 'Fallen infantry explode, damaging nearby enemies.',
    ...lastBlast,
  },
  sappers: { contentId: 6360, name: 'Sappers', effect: 'Breaking a wall brings down adjacent sections.' },
  deadeye: { contentId: 46105, name: 'Deadeye', effect: 'Arrows deal double damage to guards.' },
  siegecraft: { contentId: 55521, name: 'Siegecraft', effect: 'Troop attacks deal 50% more damage to buildings.' },
  reserves: { contentId: 36287, name: 'Reserves', effect: 'Hold still to summon a wider line of troops.' },
} as const
export type Ability = keyof typeof abilities
export const spells = {
  haste: { contentId: 39246, name: 'Haste', effect: 'Troops run 50% faster.' },
  aegis: { contentId: 13289, name: 'Aegis', effect: 'Your army takes no damage.' },
  fury: { contentId: 31964, name: 'Fury', effect: 'Troop attacks deal double damage.' },
} as const
export type Spell = keyof typeof spells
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
type Node = Readonly<{ reward: Reward, children: readonly Node[], branch?: string }>
export type ArmyPlan = Readonly<{ race: Race, catalog: UnitCatalog, root: Node }>

const skill = (id: Ability, ...children: Node[]): Node => ({ reward: { kind: 'ability', id }, children })
const train = (id: Upgrade, ...children: Node[]): Node => ({ reward: { kind: 'training', id }, children })
const spell = (id: Spell, ...children: Node[]): Node => ({ reward: { kind: 'spell', id }, children })

const branches: Record<Race, readonly Node[]> = {
  humans: [
    { ...skill('shieldWall', train('shields', skill('lastBlast')), train('swords', skill('sappers'))), branch: 'Infantry training' },
    { ...skill('fireArrows', train('volley', skill('multishot')), train('longbows', skill('deadeye'))), branch: 'Ranged training' },
    { ...skill('reserves', train('march', skill('siegecraft'))), branch: 'Army training' },
    { ...spell('haste', spell('aegis')), branch: 'Spells' },
  ],
  demons: [
    { ...skill('lastBlast', skill('sappers', train('swords')), skill('shieldWall', train('shields'))), branch: 'Infantry training' },
    { ...skill('multishot', skill('deadeye', train('longbows')), skill('fireArrows', train('volley'))), branch: 'Ranged training' },
    { ...train('march', skill('siegecraft', skill('reserves'))), branch: 'Army training' },
    { ...spell('fury', spell('haste')), branch: 'Spells' },
  ],
}

export function factionHasUpgrade(race: Race, reward: Reward): boolean {
  function includes(node: Node): boolean {
    const candidate = node.reward
    return (candidate.kind !== 'unit' && reward.kind !== 'unit' && candidate.kind === reward.kind && candidate.id === reward.id)
      || node.children.some(includes)
  }
  return branches[race].some(includes)
}

export function createArmyPlan(catalog: UnitCatalog): ArmyPlan {
  const { race, opening, order } = catalog
  function recruit(slot: UnitSlot): Node {
    const children = order.filter(spec => spec.requires === slot).map(spec => recruit(spec.slot))
    if (slot === opening.ranged) children.push(...branches[race])
    return { reward: { kind: 'unit', troop: slot }, children }
  }
  return { race, catalog, root: recruit(opening.starter) }
}

export const plans = {
  humans: createArmyPlan(unitCatalogs.humans),
  demons: createArmyPlan(unitCatalogs.demons),
} satisfies Record<Race, ArmyPlan>

export function armyFor(plan: ArmyPlan, rewards: Rewards) {
  const recruits = new Set<UnitSlot>([plan.catalog.opening.starter])
  const learned = new Set<Ability>()
  const spells = new Set<Spell>()
  const upgrades = { ...baseRanks }
  for (const reward of rewards) {
    if (reward.kind === 'unit') recruits.add(reward.troop)
    else if (reward.kind === 'ability') learned.add(reward.id)
    else if (reward.kind === 'spell') spells.add(reward.id)
    else upgrades[reward.id]++
  }
  const roster: Roster = plan.catalog.order.filter(({ slot }) => recruits.has(slot)).map(({ slot }) => slot)
  return { playerRace: plan.race, roster, abilities: learned, upgrades, spells }
}

export function openingRecruited(plan: ArmyPlan, roster: Roster): boolean {
  const { frontline, ranged } = plan.catalog.opening
  return roster.includes(frontline) && roster.includes(ranged)
}

export type TreeNode = Readonly<{
  reward: Reward
  branch?: string
  rank: number
  limit: number
  available: boolean
  openingUnit: boolean
  children: readonly TreeNode[]
}>

export function upgradeTree(plan: ArmyPlan, rewards: Rewards, points: number, milestone?: OpeningMilestone) {
  const army = armyFor(plan, rewards)
  const { starter, frontline, ranged } = plan.catalog.opening
  const ready = milestone === openingMilestones.expeditionAvailable || openingRecruited(plan, army.roster)
  function visit({ reward, branch, children }: Node, unlocked: boolean): TreeNode {
    const rank = reward.kind === 'training' ? army.upgrades[reward.id]
      : reward.kind === 'unit' ? Number(army.roster.includes(reward.troop))
      : reward.kind === 'ability' ? Number(army.abilities.has(reward.id))
      : Number(army.spells.has(reward.id))
    const limit = reward.kind === 'training' ? maxRank : 1
    const openingUnit = reward.kind === 'unit' && (reward.troop === starter || reward.troop === frontline || reward.troop === ranged)
    return {
      reward, branch, rank, limit, openingUnit,
      available: (ready || openingUnit) && points >= upgradeCost && unlocked && rank < limit,
      children: children.map(child => visit(child, rank > 0)),
    }
  }
  return visit(plan.root, true)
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
  let tree = upgradeTree(plan, draft, remaining, milestone)
  for (const reward of choices) {
    // Removing a prerequisite also removes pending upgrades that relied on it.
    const key = rewardKey(reward)
    if (selected.some(choice => rewardKey(choice) === key) || !canSelect(tree, key)) continue
    draft.push(reward)
    selected.push(reward)
    remaining -= upgradeCost
    tree = upgradeTree(plan, draft, remaining, milestone)
  }
  const { frontline, ranged } = plan.catalog.opening
  const openingMilestone = milestone === openingMilestones.expeditionAvailable
      || (draft.some(reward => reward.kind === 'unit' && reward.troop === frontline)
        && draft.some(reward => reward.kind === 'unit' && reward.troop === ranged))
    ? openingMilestones.expeditionAvailable
    : draft.length || milestone === openingMilestones.factionLocked
      ? openingMilestones.factionLocked : openingMilestones.factionChoice
  return { draft, selected, remaining, tree, openingMilestone, complete: mastered(tree) }
}
