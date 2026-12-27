import { troops } from './content/creatures.ts'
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
  swords: { name: 'Sword drill', effect: 'Infantry attack speed', value: (r: number) => `+${Math.round(100 * sword.ticks / swingTicks(r) - 100)}%` },
  shields: { name: 'Iron shields', effect: 'Hits blocked by infantry', value: (r: number) => `${blockPercent(r)}%` },
  volley: { name: 'Quick draw', effect: 'Archer fire rate', value: (r: number) => `+${Math.round(100 * bow.ticks / shotTicks(r) - 100)}%` },
  longbows: { name: 'Longbows', effect: 'Archer siege range', value: (r: number) => String(range(r)) },
  march: { name: 'Forced march', effect: 'Army movement speed', value: (r: number) => `+${marchBonus(r)}%` },
}

export type Upgrade = keyof typeof upgrades
export type Ranks = Readonly<Record<Upgrade, number>>
export const upgradeIds = Object.keys(upgrades) as Upgrade[]
export const baseRanks: Ranks = { swords: 0, shields: 0, volley: 0, longbows: 0, march: 0 }
export type Rewards = ReadonlyMap<number, Upgrade>

export function ranksFor(rewards: Rewards): Ranks {
  const ranks = { ...baseRanks }
  for (const id of rewards.values()) ranks[id]++
  return ranks
}

export function rewardChoices(seed: number, level: number, rewards: Rewards): Upgrade[] {
  if (rewards.has(level) || level === Number.MAX_SAFE_INTEGER) return []
  const ranks = ranksFor(rewards)
  const roll = random(seed ^ Math.imul(level, 0x85ebca6b))
  const pool = upgradeIds.filter(id => ranks[id] < maxRank)
  const choices: Upgrade[] = []
  for (const pair of [['swords', 'shields'], ['volley', 'longbows']] as const) {
    const available = pair.filter(id => pool.includes(id))
    if (!available.length) continue
    const pick = available[roll(available.length)]
    choices.push(pick)
    pool.splice(pool.indexOf(pick), 1)
  }
  while (pool.length && choices.length < 3) {
    choices.push(...pool.splice(roll(pool.length), 1))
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
