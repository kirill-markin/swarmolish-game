import { troop, troops, type Troop } from './content/creatures.ts'
import { random } from './random.ts'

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
  swords: { requires: [troop.infantry], name: 'Sword drill', effect: 'Infantry attack speed', value: (r: number) => `+${Math.round(100 * sword.ticks / swingTicks(r) - 100)}%` },
  shields: { requires: [troop.infantry], name: 'Iron shields', effect: 'Hits blocked by infantry', value: (r: number) => `${blockPercent(r)}%` },
  volley: { requires: [troop.archer], name: 'Quick draw', effect: 'Archer fire rate', value: (r: number) => `+${Math.round(100 * bow.ticks / shotTicks(r) - 100)}%` },
  longbows: { requires: [troop.archer], name: 'Longbows', effect: 'Archer siege range', value: (r: number) => String(range(r)) },
  march: { requires: [], name: 'Forced march', effect: 'Army movement speed', value: (r: number) => `+${marchBonus(r)}%` },
}

export type Upgrade = keyof typeof upgrades
export type Ranks = Readonly<Record<Upgrade, number>>
export const upgradeIds = Object.keys(upgrades) as Upgrade[]
export const baseRanks: Ranks = { swords: 0, shields: 0, volley: 0, longbows: 0, march: 0 }

export const abilities = {
  shieldWall: { requires: [troop.infantry], name: 'Shield wall', effect: 'Each infantry soldier survives one lethal hit.' },
  fireArrows: {
    requires: [troop.archer], name: 'Fire arrows', effect: 'Arrows set keeps and towers on fire.',
    damage: 2, interval: 10, pulses: 6,
  },
  multishot: { requires: [troop.archer], name: 'Multishot', effect: 'Archers shoot a second enemy in range.' },
  lastBlast: {
    requires: [troop.infantry], name: 'Last blast', effect: 'Fallen infantry explode, damaging nearby enemies.',
    damage: 3, radius: 26,
  },
  sappers: { requires: [troop.infantry], name: 'Sappers', effect: 'Breaking a wall brings down adjacent sections.' },
  reserves: { requires: [], name: 'Reserves', effect: 'Hold still to summon a wider line of troops.' },
} as const
export type Ability = keyof typeof abilities
export type Reward =
  | { kind: 'unit', troop: Troop }
  | { kind: 'ability', id: Ability }
  | { kind: 'training', id: Upgrade }
export type Rewards = ReadonlyMap<number, Reward>
export type Roster = readonly [Troop, ...Troop[]]
export type ArmyPlan = Readonly<{
  roster: Roster
  abilities: readonly Ability[]
  training: readonly Upgrade[]
}>

// Roster order controls the starter, subsequent recruits and brush shortcuts.
// The first two eligible abilities introduce the faction before random draws.
export const campaign: ArmyPlan = {
  roster: [troop.infantry, troop.archer],
  abilities: ['shieldWall', 'fireArrows', 'multishot', 'lastBlast', 'sappers', 'reserves'],
  training: upgradeIds,
}

export function armyFor(plan: ArmyPlan, rewards: Rewards) {
  const roster: [Troop, ...Troop[]] = [plan.roster[0]]
  const learned = new Set<Ability>()
  const upgrades = { ...baseRanks }
  for (const reward of rewards.values()) {
    if (reward.kind === 'unit') roster.push(reward.troop)
    else if (reward.kind === 'ability') learned.add(reward.id)
    else upgrades[reward.id]++
  }
  return { roster, abilities: learned, upgrades }
}

export const cardCount = 3
const trainingStarts = 6

export function rewardChoices(plan: ArmyPlan, seed: number, level: number, rewards: Rewards): Reward[] {
  if (rewards.has(level) || level === Number.MAX_SAFE_INTEGER) return []
  const army = armyFor(plan, rewards)
  const win = rewards.size + 1
  const limit = Math.min(win, cardCount)
  const roll = random(seed ^ Math.imul(level, 0x85ebca6b))
  const choices: Reward[] = []
  const recruit = plan.roster.find(kind => !army.roster.includes(kind))
  if (recruit !== undefined) choices.push({ kind: 'unit', troop: recruit })
  if (choices.length === limit) return choices

  const unlocked = (kind: Troop) => army.roster.includes(kind)
  const skills = plan.abilities.filter(id => !army.abilities.has(id) && abilities[id].requires.every(unlocked))
  const ranks = plan.training.filter(id => army.upgrades[id] < maxRank && upgrades[id].requires.every(unlocked))
  // Keep a new mechanic on offer while one remains. Small rosters can run out early.
  const skillSlots = win < trainingStarts ? limit : Math.max(1, limit - ranks.length)
  while (skills.length && choices.length < skillSlots) {
    const index = win <= 2 ? 0 : roll(skills.length)
    choices.push({ kind: 'ability', id: skills.splice(index, 1)[0] })
  }
  while (ranks.length && choices.length < limit) {
    choices.push({ kind: 'training', id: ranks.splice(roll(ranks.length), 1)[0] })
  }
  return choices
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
