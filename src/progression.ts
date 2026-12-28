import { unit, unitFor, unitOrder, type Power, type UnitId } from './content/units.ts'
import type { Race } from './content/races.ts'
import type { Location } from './generation/campaign.ts'

export const maxRank = 5
export const upgradeCost = 1
const capturePoints = 1
const [sword] = unitFor('humans', unit.infantry).powers
const [bow] = unitFor('humans', unit.archer).powers
const swingTicks = (ticks: number, rank: number) => ticks - 2 * rank
const shotTicks = (ticks: number, rank: number) => ticks - 4 * rank
const rangeBonus = (rank: number) => 8 * rank
const marchBonus = (rank: number) => 8 * rank
export const blockPercent = (rank: number) => 10 * rank

export const upgrades = {
  swords: { name: 'Sword drill', effect: 'Infantry attack speed', value: (r: number) => `+${Math.round(100 * sword.ticks / swingTicks(sword.ticks, r) - 100)}%` },
  shields: { name: 'Iron shields', effect: 'Hits blocked by infantry', value: (r: number) => `${blockPercent(r)}%` },
  volley: { name: 'Quick draw', effect: 'Archer fire rate', value: (r: number) => `+${Math.round(100 * bow.ticks / shotTicks(bow.ticks, r) - 100)}%` },
  longbows: { name: 'Longbows', effect: 'Archer siege range', value: (r: number) => `+${rangeBonus(r)}` },
  march: { name: 'Forced march', effect: 'Army movement speed', value: (r: number) => `+${marchBonus(r)}%` },
}

export type Upgrade = keyof typeof upgrades
export type Ranks = Readonly<Record<Upgrade, number>>
export const baseRanks: Ranks = { swords: 0, shields: 0, volley: 0, longbows: 0, march: 0 }

export const abilities = {
  shieldWall: { name: 'Shield wall', effect: 'Each infantry soldier survives one lethal hit.' },
  fireArrows: {
    name: 'Fire arrows', effect: 'Arrows set keeps and towers on fire.',
    damage: 8, interval: 10, pulses: 6,
  },
  multishot: { name: 'Multishot', effect: 'Archers shoot a second enemy in range.' },
  lastBlast: {
    name: 'Last blast', effect: 'Fallen infantry explode, damaging nearby enemies.',
    damage: 12, radius: 26,
  },
  sappers: { name: 'Sappers', effect: 'Breaking a wall brings down adjacent sections.' },
  deadeye: { name: 'Deadeye', effect: 'Arrows deal double damage to guards.' },
  siegecraft: { name: 'Siegecraft', effect: 'Troop attacks deal 50% more damage to buildings.' },
  reserves: { name: 'Reserves', effect: 'Hold still to summon a wider line of troops.' },
} as const
export type Ability = keyof typeof abilities
export const spells = {
  haste: { name: 'Haste', effect: 'Troops run 50% faster.' },
  aegis: { name: 'Aegis', effect: 'Your army takes no damage.' },
  fury: { name: 'Fury', effect: 'Troop attacks deal double damage.' },
} as const
export type Spell = keyof typeof spells
export const duration = 4
export const cooldown = 20

export type Reward =
  | { kind: 'unit', troop: UnitId }
  | { kind: 'ability', id: Ability }
  | { kind: 'training', id: Upgrade }
  | { kind: 'spell', id: Spell }
export type Rewards = readonly Reward[]
export type Roster = readonly UnitId[]
type Node = Readonly<{ reward: Reward, children: readonly Node[], branch?: string }>
export type ArmyPlan = Readonly<{ race: Race, root: Node }>

const skill = (id: Ability, ...children: Node[]): Node => ({ reward: { kind: 'ability', id }, children })
const train = (id: Upgrade, ...children: Node[]): Node => ({ reward: { kind: 'training', id }, children })
const spell = (id: Spell, ...children: Node[]): Node => ({ reward: { kind: 'spell', id }, children })

function recruitParent(race: Race, id: UnitId): UnitId | null {
  if (id === unit.worker) return null
  if (id === unit.infantry) return unit.worker
  if (id === unit.archer) return unit.infantry
  if (id === unit.legendary) return unit.greatswordElite
  if (id === unit.greatsword) return unit.infantryElite
  // The first two points go toward a frontline and ranged support.
  if (id === unit.infantryVeteran) return unit.archer
  return unitFor(race, id).previousRank ?? unit.archer
}

function plan(race: Race, melee: Node, bows: Node, army: Node, magic: Node): ArmyPlan {
  function recruit(id: UnitId): Node {
    const children = unitOrder.filter(child => recruitParent(race, child) === id).map(recruit)
    if (id === unit.archer) children.push(
      { ...melee, branch: 'Infantry training' },
      { ...bows, branch: 'Ranged training' },
      { ...army, branch: 'Army training' },
      { ...magic, branch: 'Spells' },
    )
    return { reward: { kind: 'unit', troop: id }, children }
  }
  return { race, root: recruit(unit.worker) }
}

export const plans: Record<Race, ArmyPlan> = {
  humans: plan('humans',
    skill('shieldWall', train('shields', skill('lastBlast')), train('swords', skill('sappers'))),
    skill('fireArrows', train('volley', skill('multishot')), train('longbows', skill('deadeye'))),
    skill('reserves', train('march', skill('siegecraft'))),
    spell('haste', spell('aegis')),
  ),
  demons: plan('demons',
    skill('lastBlast', skill('sappers', train('swords')), skill('shieldWall', train('shields'))),
    skill('multishot', skill('deadeye', train('longbows')), skill('fireArrows', train('volley'))),
    train('march', skill('siegecraft', skill('reserves'))),
    spell('fury', spell('haste')),
  ),
}

export function armyFor(plan: ArmyPlan, rewards: Rewards) {
  const recruits = new Set<UnitId>([unit.worker])
  const learned = new Set<Ability>()
  const spells = new Set<Spell>()
  const upgrades = { ...baseRanks }
  for (const reward of rewards) {
    if (reward.kind === 'unit') recruits.add(reward.troop)
    else if (reward.kind === 'ability') learned.add(reward.id)
    else if (reward.kind === 'spell') spells.add(reward.id)
    else upgrades[reward.id]++
  }
  const roster: Roster = unitOrder.filter(id => recruits.has(id))
  return { playerRace: plan.race, roster, abilities: learned, upgrades, spells }
}

export type TreeNode = Readonly<{
  reward: Reward
  branch?: string
  rank: number
  limit: number
  available: boolean
  children: readonly TreeNode[]
}>

export function upgradeTree(plan: ArmyPlan, rewards: Rewards, points: number) {
  const army = armyFor(plan, rewards)
  function visit({ reward, branch, children }: Node, unlocked: boolean): TreeNode {
    const rank = reward.kind === 'training' ? army.upgrades[reward.id]
      : reward.kind === 'unit' ? Number(army.roster.includes(reward.troop))
      : reward.kind === 'ability' ? Number(army.abilities.has(reward.id))
      : Number(army.spells.has(reward.id))
    const limit = reward.kind === 'training' ? maxRank : 1
    return {
      reward, branch, rank, limit, available: points >= upgradeCost && unlocked && rank < limit,
      children: children.map(child => visit(child, rank > 0)),
    }
  }
  return visit(plan.root, true)
}

export function trainUnit(race: Race, id: UnitId, ranks: Ranks) {
  const spec = unitFor(race, id)
  const [power] = spec.powers
  const powers: readonly [Power, ...Power[]] = spec.line === 'infantry'
    ? [{ ...power, ticks: swingTicks(power.ticks, ranks.swords) }]
    : spec.line === 'ranged' ? [{ ...power, ticks: shotTicks(power.ticks, ranks.volley) }]
    : spec.powers
  return {
    ...spec,
    body: { ...spec.body, speed: spec.body.speed * (1 + marchBonus(ranks.march) / 100) },
    powers,
    structureRange: spec.line === 'ranged' ? power.trigger + rangeBonus(ranks.longbows) : undefined,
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

export function prepareArmy(plan: ArmyPlan, rewards: Rewards, points: number, choices: readonly Reward[]) {
  const draft = [...rewards]
  const selected: Reward[] = []
  let remaining = points
  let tree = upgradeTree(plan, draft, remaining)
  for (const reward of choices) {
    // Removing a prerequisite also removes pending upgrades that relied on it.
    const key = rewardKey(reward)
    if (selected.some(choice => rewardKey(choice) === key) || !canSelect(tree, key)) continue
    draft.push(reward)
    selected.push(reward)
    remaining -= upgradeCost
    tree = upgradeTree(plan, draft, remaining)
  }
  return { draft, selected, remaining, tree, complete: mastered(tree) }
}
