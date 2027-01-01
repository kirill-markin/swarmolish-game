import { formatNumber as format } from './format.ts'
import { villageRoute } from './journal.ts'
import { captureVillage } from './map-lessons.ts'

export const chapters = {
  village: 'First Blood',
  clearing: 'Beyond the Clearing',
  threat: 'Growing Threat',
  siege: 'The First Siege',
  destruction: 'Trail of Destruction',
  kingdom: 'A Rising Kingdom',
  bastions: 'Breaking the Bastions',
  giants: 'The Fall of Giants',
  empires: 'Age of Empires',
  domination: 'World Domination',
}

export const titles = {
  village: captureVillage,
  clearing: 'Expand your kingdom',
  threat: 'Raise your banner',
  siege: 'Press the attack',
  castle: 'Capture your first castle',
  destruction: 'Sweep through the countryside',
  buildings: 'Demolish buildings',
  kingdom: 'Extend your borders',
  city: 'Conquer your first city',
  bastions: 'Overrun rival settlements',
  citadel: 'Storm a citadel',
  factions: 'Fight on two fronts',
  giants: 'Build an empire',
  enemies: 'Defeat enemy troops',
  metropolis: 'Return to the Metropolis',
  empires: 'Unite the realm',
  citadels: 'Break the citadels',
  metropolises: 'Topple the great cities',
  strongholds: 'Seize castles and strongholds',
  domination: 'Conquer every settlement',
}

export const descriptions = {
  village: () => villageRoute,
  clearing: (n: number) => `Claim ${format(n)} settlements beyond the clearing. The western village counts.`,
  threat: (n: number) => `Bring ${format(n)} settlements under your banner. Follow the roads or strike out across open ground.`,
  siege: (n: number) => `Conquer ${format(n)} settlements. Choose your battles in any order.`,
  castle: () => 'Take a castle. Break through its walls or use a Portal to summon troops inside.',
  destruction: (n: number) => `Rule ${format(n)} settlements. Ruins count even if you never rebuild.`,
  buildings: (n: number) => `Destroy ${format(n)} buildings in battle. Every fallen hut and tower counts.`,
  kingdom: (n: number) => `Extend your kingdom to ${format(n)} settlements. You can attack beyond your borders.`,
  city: () => 'Capture a city. Destroy recruitment buildings early to stop reinforcements.',
  bastions: (n: number) => `Control ${format(n)} settlements. Even distant outposts count.`,
  citadel: () => 'Conquer a citadel. Bring siege troops to tear down its defenses.',
  factions: () => 'Capture settlements from both factions. The original faction counts even after you rebuild.',
  giants: (n: number) => `Grow your empire to ${format(n)} settlements. Legendary spells can claim several at once.`,
  enemies: (n: number) => `Defeat ${format(n)} enemies in battle, including guards and reinforcements.`,
  metropolis: () => 'Capture the Metropolis closest to the starting clearing. Watch for its guardian.',
  empires: (n: number) => `Unite ${format(n)} settlements. Send your wizard across the water to reach distant islands.`,
  citadels: () => 'Capture at least half the citadels on the map.',
  metropolises: () => 'Conquer at least half the Metropolises on the map.',
  strongholds: (n: number) => `Capture ${format(n)} castles or strongholds in any combination.`,
  domination: (_goal: number, left: number) => left === 0 ? 'The whole map is yours.'
    : `Claim the whole map, including the clearing and islands. ${left === 1 ? 'One enemy settlement remains.' : `${format(left)} enemy settlements remain.`}`,
}

export const withReward = (description: string) => `${description} +1 upgrade point.`
export const humans = (count: number, goal: number) => `Human settlements ${format(count)}/${format(goal)}`
export const demons = (count: number, goal: number) => `Demon settlements ${format(count)}/${format(goal)}`

export const holdTheLine = 'Hold the Line'
export const repelInvasion = () => 'Repel your first enemy invasion.'
export const guardian = 'Guardian of the Realm'
export const defendSettlements = (n: number) => `Defend ${format(n)} settlements against invasion.`
export const unbreakable = 'Unbreakable'
export const surviveAttacks = (n: number) => `Survive ${format(n)} enemy attacks.`
export const revenge = 'Revenge'
export const recaptureSettlement = () => 'Recapture a settlement you lost to the enemy.'
