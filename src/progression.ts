import { troop, troops, type Troop } from './content/creatures.ts'
import type { Race } from './content/races.ts'

export const maxRank = 5
const [infantry, archer] = troops
const sword = infantry.attacks[0]
const bow = archer.attacks[0]
const swingTicks = (rank: number) => sword.ticks - 2 * rank
const shotTicks = (rank: number) => bow.ticks - 4 * rank
const range = (rank: number) => bow.trigger + 8 * rank
const marchBonus = (rank: number) => 8 * rank
const blockPercent = (rank: number) => 10 * rank

export const upgrades = {
  swords: { name: 'Sword drill', effect: 'Infantry attack speed', value: (r: number) => `+${Math.round(100 * sword.ticks / swingTicks(r) - 100)}%` },
  shields: { name: 'Iron shields', effect: 'Hits blocked by infantry', value: (r: number) => `${blockPercent(r)}%` },
  volley: { name: 'Quick draw', effect: 'Archer fire rate', value: (r: number) => `+${Math.round(100 * bow.ticks / shotTicks(r) - 100)}%` },
  longbows: { name: 'Longbows', effect: 'Archer siege range', value: (r: number) => String(range(r)) },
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
  siegecraft: { name: 'Siegecraft', effect: 'Swords and arrows deal 50% more damage to buildings.' },
  reserves: { name: 'Reserves', effect: 'Hold still to summon a wider line of troops.' },
} as const
export type Ability = keyof typeof abilities
export const spells = {
  haste: { name: 'Haste', effect: 'Troops run 50% faster.' },
  aegis: { name: 'Aegis', effect: 'Your army takes no damage.' },
  fury: { name: 'Fury', effect: 'Sword and arrow hits deal double damage.' },
} as const
export type Spell = keyof typeof spells
export const duration = 4
export const cooldown = 20

export type Reward =
  | { kind: 'unit', troop: Troop }
  | { kind: 'ability', id: Ability }
  | { kind: 'training', id: Upgrade }
  | { kind: 'spell', id: Spell }
export type Rewards = ReadonlyMap<number, Reward>
export type Roster = readonly [Troop, ...Troop[]]
type Node = Readonly<{ reward: Reward, children: readonly Node[], branch?: string }>
export type ArmyPlan = Readonly<{ starter: Troop, root: Node }>

const skill = (id: Ability, ...children: Node[]): Node => ({ reward: { kind: 'ability', id }, children })
const train = (id: Upgrade, ...children: Node[]): Node => ({ reward: { kind: 'training', id }, children })
const spell = (id: Spell, ...children: Node[]): Node => ({ reward: { kind: 'spell', id }, children })

function plan(melee: Node, bows: Node, army: Node, magic: Node): ArmyPlan {
  return {
    starter: troop.infantry,
    root: {
      reward: { kind: 'unit', troop: troop.archer },
      children: [
        { ...melee, branch: 'Infantry' },
        { ...bows, branch: 'Archers' },
        { ...army, branch: 'Army' },
        { ...magic, branch: 'Spells' },
      ],
    },
  }
}

export const plans: Record<Race, ArmyPlan> = {
  humans: plan(
    skill('shieldWall', train('shields', skill('lastBlast')), train('swords', skill('sappers'))),
    skill('fireArrows', train('volley', skill('multishot')), train('longbows', skill('deadeye'))),
    skill('reserves', train('march', skill('siegecraft'))),
    spell('haste', spell('aegis')),
  ),
  demons: plan(
    skill('lastBlast', skill('sappers', train('swords')), skill('shieldWall', train('shields'))),
    skill('multishot', skill('deadeye', train('longbows')), skill('fireArrows', train('volley'))),
    train('march', skill('siegecraft', skill('reserves'))),
    spell('fury', spell('haste')),
  ),
}

export function armyFor(plan: ArmyPlan, rewards: Rewards) {
  const roster: [Troop, ...Troop[]] = [plan.starter]
  const learned = new Set<Ability>()
  const spells = new Set<Spell>()
  const upgrades = { ...baseRanks }
  for (const reward of rewards.values()) {
    if (reward.kind === 'unit') roster.push(reward.troop)
    else if (reward.kind === 'ability') learned.add(reward.id)
    else if (reward.kind === 'spell') spells.add(reward.id)
    else upgrades[reward.id]++
  }
  return { roster, abilities: learned, upgrades, spells }
}

export type TreeNode = Readonly<{
  reward: Reward
  branch?: string
  rank: number
  limit: number
  available: boolean
  children: readonly TreeNode[]
}>

export function upgradeTree(plan: ArmyPlan, level: number | undefined, rewards: Rewards) {
  const army = armyFor(plan, rewards)
  const paid = level === undefined || rewards.has(level) || level === Number.MAX_SAFE_INTEGER
  function visit({ reward, branch, children }: Node, unlocked: boolean): TreeNode {
    const rank = reward.kind === 'training' ? army.upgrades[reward.id]
      : reward.kind === 'unit' ? Number(army.roster.includes(reward.troop))
      : reward.kind === 'ability' ? Number(army.abilities.has(reward.id))
      : Number(army.spells.has(reward.id))
    const limit = reward.kind === 'training' ? maxRank : 1
    return {
      reward, branch, rank, limit, available: !paid && unlocked && rank < limit,
      children: children.map(child => visit(child, rank > 0)),
    }
  }
  return visit(plan.root, true)
}

export function trainArmy(ranks: Ranks) {
  const speed = 1 + marchBonus(ranks.march) / 100
  return {
    block: blockPercent(ranks.shields),
    siegeRange: range(ranks.longbows),
    troops: [
      {
        ...infantry,
        body: { ...infantry.body, speed: infantry.body.speed * speed },
        attacks: [{ ...sword, ticks: swingTicks(ranks.swords) }],
      },
      {
        ...archer,
        body: { ...archer.body, speed: archer.body.speed * speed },
        attacks: [{ ...bow, ticks: shotTicks(ranks.volley) }],
      },
    ],
  } as const
}

export function victoryPoints(level: number, rewards: Rewards, unspent: readonly number[]) {
  return rewards.has(level) || unspent.includes(level) ? unspent : [...unspent, level]
}

function mastered(node: TreeNode): boolean {
  return node.rank === node.limit && node.children.every(mastered)
}

export function prepareArmy(plan: ArmyPlan, rewards: Rewards, points: readonly number[], choices: readonly Reward[]) {
  if (choices.length > points.length) throw new RangeError('Each upgrade requires a victory point')
  const draft = new Map(rewards)
  for (const [i, reward] of choices.entries()) draft.set(points[i], reward)
  const tree = upgradeTree(plan, points[choices.length], draft)
  const complete = mastered(tree)
  const remaining = complete ? [] : points.slice(choices.length)
  return { draft, remaining, tree, complete, ready: tree.rank > 0 }
}
