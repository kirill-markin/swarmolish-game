import type { Ability } from '../../progression.ts'

export const abilityLabels = {
  wideBrush: { name: 'Wide Brush', effect: 'Draw three rows of troops in one stroke.' },
  magicalPresence: { name: 'Magical Presence I', effect: 'Cast spells, summon troops and sustain your army twice as far from the wizard.' },
  magicalPresenceII: { name: 'Magical Presence II', effect: 'Double your casting and summoning range again. Troops can now roam 4× as far.' },
  vitality: { name: 'Vitality', effect: 'Double the wizard’s maximum health.' },
  regeneration: { name: 'Regeneration', effect: 'The wizard recovers twice as fast outside combat.' },
  sappers: { name: 'Sappers', effect: 'Breaking a wall brings down adjacent sections on the same straight run.' },
  magicReserve: { name: 'Magic Reserve', effect: 'Store two charges of each common spell.' },
  soulHarvest: { name: 'Soul Harvest', effect: 'Each enemy death removes 0.1 s from spell cooldowns, up to 2 s every 5 s.' },
  bloodSacrifice: { name: 'Blood Sacrifice', effect: 'Every ten fallen summons restore 1 wizard HP, up to 4 HP every 5 s.' },
  spellEcho: { name: 'Spell Echo', effect: 'Common spells repeat once at reduced power.' },
  phoenix: { name: 'Phoenix', effect: 'Once per campaign, a lethal hit restores all wizard HP and burns nearby enemies.' },
  raiseSettlement: { name: 'Raise Settlement', effect: 'Spend points in My Kingdom to build on captured ruins or grow a settlement within the wizard’s reach.' },
  transfiguration: { name: 'Transfiguration', effect: 'Change a nearby settlement’s faction for free in My Kingdom. Keep its level. The spell needs time to recharge.' },
  teleport: { name: 'Teleport', effect: 'In My Kingdom, move the wizard instantly from a nearby settlement to another of your settlements.' },
} satisfies Record<Ability, { name: string, effect: string }>

export const traits = {
  torches: ['Torches', 'Ignite wooden buildings with melee hits.'],
  lastStand: ['Last Stand', 'Survive one lethal hit.'],
  fireArrows: ['Fire Arrows', 'Set wooden buildings alight.'],
  skyHunter: ['Sky Hunter', 'Deal double damage to fliers.'],
  secondAlly: ['Paired Care', 'Heal a second ally in range.'],
  deathPulse: ['Parting Light', 'Heal nearby allies on death.'],
  knockback: ['Trample', 'Knock light troops aside during a charge.'],
  pierce: ['Running Lance', 'Pierce several enemies in line during a charge.'],
  roof: ['Covered Ram', 'Take half damage from incoming arrows.'],
  silence: ['Silence', 'Briefly stop a struck tower or castle from firing.'],
  fragments: ['Stone Fragments', 'Shards deal 35% of the shot’s damage to nearby buildings.'],
  burningShots: ['Burning Shot', 'Ignite wooden buildings near the impact.'],
  wings: ['Wings of Light', 'Extend the radius of protection from 84 to 130 px.'],
  cleave: ['Long Blade', 'Extend the line of Heaven’s Judgment from 166 to 218 px.'],
  sacredGround: ['Sacred Ground', 'Keep healing allies in the sword’s wake for longer.'],
  blind: ['Radiance', 'Briefly blind nearby enemies on landing.'],
  pillar: ['Final Judgment', 'Strike enemies with a pillar of light on death.'],
  backstab: ['Backstab', 'Deal double damage to troops from behind.'],
  spines: ['Barbed Fan', 'Add two spines to each volley.'],
  poison: ['Venom', 'Poison living targets, dealing damage over time.'],
  sprint: ['Blood Scent', 'Move 50% faster in pursuit of wounded prey.'],
  execute: ['Execution', 'Deal triple damage to enemies below 25% health.'],
  interrupt: ['Interrupt', 'Interrupt the enemy’s attack windup.'],
  sweep: ['Heavy Swing', 'Hit enemies next to the primary target.'],
  firstHit: ['Diving Strike', 'Deal double damage on the first hit after landing.'],
  abduction: ['Abduction', 'Lift a light ground troop and drop it for 18 damage.'],
  ignite: ['Firebomb', 'Ignite wood around the explosion.'],
  stone: ['Stonebreaker', 'Deal double damage on direct hits to stone walls and gates.'],
  swallow: ['Bottomless Bite', 'Swallow up to three small troops in one bite.'],
  feast: ['Feast', 'Recover 30 HP for each enemy digested.'],
  hellfire: ['Hellfire', 'Widen and lengthen the cone of fire.'],
  burningGround: ['Burning Ground', 'Leave burning ground in the wake of Hellfire.'],
  bloodHarvest: ['Blood Harvest', 'Extend the reach of healing from enemy deaths.'],
  fissures: ['Fissures', 'Open flaming cracks during Earthquake.'],
  gates: ['Infernal Gates', 'Open temporary gates that release Imps after mass enemy deaths.'],
} as const

export const spellStatsLabels = {
  damage: ['Damage', ' HP'], healing: ['Healing', ' HP'], radius: ['Radius', ' px'],
  cooldown: ['Cooldown', ' s'], knockback: ['Knockback', ' px'], density: ['Arrow density', ''],
  length: ['Length', ' px'], strength: ['Strength', ''], duration: ['Duration', ' s'],
  distance: ['Travel distance', ' px'], count: ['Targets', ''],
} as const

export const statNames = {
  damage: 'Damage', health: 'Maximum health', range: 'Reach', firingRate: 'Reload time',
  healing: 'Healing', speed: 'Speed', woodDamage: 'Damage to wood', shieldDurability: 'Frontal arrow block',
  coverWidth: 'Cover width', chargeDamage: 'Charge damage', breachDamage: 'Damage to gates and walls',
  armorDamage: 'Damage to armor', exposure: 'Exposure', blastRadius: 'Blast radius',
  capacity: 'Stomach capacity', digestion: 'Digestion time',
}
export const hp = (n: number) => `${n} HP`
export const extraHp = (n: number) => `+${n} HP`
export const pixels = (n: number) => `${n} px`
export const seconds = (n: string) => `${n} s`
export const speed = (n: string) => `${n} px/s`
export const percent = (n: number) => `${n}%`
export const extraPercent = (n: number) => `+${n}%`
export const troops = (n: number) => `${n} troops`
export const split = ['Split', 'Burst into three smaller fireballs on impact.'] as const
export const burningGround = ['Burning Ground', 'Leave a burning patch at the impact point.'] as const
export const meteors = 'Meteors'
export const raisedTroops = 'Raised troops'
export const worldLimit = 'World limit'
export const improvement = (owner: string, before: string, after: string) => `${owner} · ${before} → ${after}`

export const sectorNames = {
  destruction: 'Destruction', support: 'Support & Control', technocrats: 'Technocrats',
  insects: 'Insects', undead: 'Undead', magic: 'Magical Creatures', kingdom: 'Kingdom Magic',
}
export const kingdomActivation = 'Journal → My Kingdom'

export const title = 'Upgrades'
export const learned = 'Learned'
export const available = 'Available'
export const selected = 'Selected'
export const locked = 'Locked'
export const futureFaction = 'Future faction'
export const tree = 'Upgrade tree'
export const selection = 'Selected upgrades'
export const buy = 'Buy'
export const passives = 'Wizard passives'
export const starter = 'Starter'
export const dismiss = 'Dismiss upgrade details'
export const zoomIn = 'Zoom in'
export const zoomOut = 'Zoom out'
export const recenter = 'Recenter tree'
export const requires = (skills: string[]) => `Requires ${skills.join(' → ')}`
export const remove = (name: string) => `Remove ${name} from selection`
export const rank = (name: string, step: number) => `${name} ${step}`
export const withDetail = (name: string, detail: string) => `${name} · ${detail}`
export const recruit = (limit: number | undefined, effect: string) => `World limit ${limit ?? 'unlimited'} · ${effect}`
export const pointsLabel = (n: number) => n === 1 ? 'Upgrade point' : 'Upgrade points'
export const price = (cost: number) => cost === 1 ? '1 point' : `${cost} points`
export const needs = (cost: number) => `Needs ${price(cost)}`
export const buyFor = (cost: number) => `Buy · ${cost} ${cost === 1 ? 'pt' : 'pts'}`
export const needFireball = 'Please buy Fireball to continue the tutorial.'
export const needPoint = 'Please buy Fireball for the tutorial. Remove a selection below to free a point.'
export const buyFireball = 'Buy Fireball.'
export const mastered = 'All upgrades mastered'
export const confirm = 'Press Buy to confirm.'
export const selectUpgrade = 'Select an upgrade to see its path.'
export const cost = 'Cost'
export const limitByRank = 'World limit by rank'
export const unlimited = 'Unlimited'
export const currentLimit = 'Current limit'
export const trainingStep = 'Training step'
export const afterTraining = 'After training'
export const spell = 'Spell'
export const passive = 'Wizard passive'
export const activation = 'Activation'
export const automatic = 'Automatic · no hotbar slot needed'
