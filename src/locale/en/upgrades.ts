import type { Ability } from '../../progression.ts'

export const abilityLabels = {
  wideBrush: { name: 'Wide Brush I', effect: 'Draw three rows of troops. Switch back to one row on the hotbar.' },
  wideBrushII: { name: 'Wide Brush II', effect: 'Draw up to seven rows of troops in one stroke.' },
  wideBrushIII: { name: 'Wide Brush III', effect: 'Draw up to fifteen rows of troops in one stroke.' },
  magicalPresence: { name: 'Magical Presence I', effect: 'Cast spells, summon troops and sustain your army twice as far from the wizard.' },
  magicalPresenceII: { name: 'Magical Presence II', effect: 'Double your casting and summoning range again. Troops can now roam 4× as far.' },
  vitality: { name: 'Vitality', effect: 'Double the wizard’s maximum health.' },
  regeneration: { name: 'Regeneration', effect: 'The wizard recovers twice as fast outside combat.' },
  sappers: { name: 'Sappers', effect: 'Breaking a wall brings down adjacent sections on the same straight run.' },
  magicReserve: { name: 'Magic Reserve', effect: 'Store two charges of each common spell.' },
  soulHarvest: { name: 'Soul Harvest', effect: 'After 20 kills, recover a charge of your most recently used common spell with a missing charge. Once every 15 s.' },
  bloodSacrifice: { name: 'Blood Sacrifice', effect: 'After 30 summons fall in combat, recover half your maximum health. Once every 15 s.' },
  spellEcho: { name: 'Spell Echo', effect: 'Common spells repeat once at reduced power.' },
  phoenix: { name: 'Phoenix', effect: 'Once per campaign, a lethal hit restores all wizard HP and burns nearby enemies.' },
  raiseSettlement: { name: 'Raise Settlement', effect: 'Spend points in My Kingdom to build on captured ruins or grow a settlement within the wizard’s reach.' },
  transfiguration: { name: 'Transfiguration', effect: 'Change a nearby settlement’s faction for free in My Kingdom. Keep its level. The spell needs time to recharge.' },
  teleport: { name: 'Teleport', effect: 'In My Kingdom, move the wizard instantly from a nearby settlement to another of your settlements.' },
} satisfies Record<Ability, { name: string, effect: string }>

export const traits = {
  woodDamage: ['Heavy Axes', 'Deal 6 damage instead of 2 to wooden buildings.'],
  shieldDurability: ['Reinforced Shields', 'Block arrows and spines from the front. Frontal tower bolts deal a quarter of their damage.'],
  coverWidth: ['Broad Shields', 'Intercept arrows up to 16 px off the firing line instead of 7.'],
  chargeDamage: ['Gallop', 'Accelerate on a straight run. Charge damage rises from 48 to 120 before armor.'],
  breachDamage: ['Siege Head', 'Break gates and walls. A hit on stone deals 400 damage instead of 150.'],
  armorDamage: ['Armor Breaker', 'Hit armored enemies for 75 damage instead of 30 before exposure.'],
  blastRadius: ['Wider Blast', 'Extend the blast radius from 25 to 48 px.'],
  capacity: ['Deep Belly', 'Swallow six small troops before digesting instead of three.'],
  speed: ['Head Start', 'Sprint for the first moments after summoning.'],
  firingRate: ['Double Shot', 'Fire a second arrow just after the first in every volley.'],
  leap: ['Pounce', 'Leap past an ally to reach wounded prey.'],
  takeoff: ['Take Flight', 'Fly for one second after a kill, even in a crowd.'],
  torches: ['Pull Down', 'Collapse a wooden building when an axe hit leaves it at one third health or less.'],
  lastStand: ['Last Stand', 'Survive one lethal hit.'],
  fireArrows: ['Fire Arrows', 'Set wooden buildings alight.'],
  skyHunter: ['Sky Hunter', 'Deal double damage to fliers.'],
  secondAlly: ['Paired Care', 'Heal a second ally in range.'],
  deathPulse: ['Parting Light', 'Heal nearby allies on death.'],
  knockback: ['Trample', 'Clear a path through a formation by throwing light troops to both sides of the charge.'],
  pierce: ['Running Lance', 'Pierce several enemies in line during a charge.'],
  roof: ['Covered Ram', 'Take one third of the damage from incoming arrows.'],
  silence: ['Silence', 'Briefly stop a struck tower or castle from firing.'],
  fragments: ['Stone Fragments', 'Extend reach from 245 to 320 px. Shards hit nearby buildings for 35% of the shot’s damage.'],
  burningShots: ['Burning Pitch', 'Scorch ground troops around the impact for 4 s. Overlapping pools do not stack.'],
  wings: ['Wings of Light', 'Extend the radius of protection from 84 to 130 px.'],
  cleave: ['Long Blade', 'Extend the strike from 166 to 250 px. Its wake heals allies for 4 s.'],
  blind: ['Radiance', 'Briefly blind nearby enemies on landing.'],
  pillar: ['Final Judgment', 'Strike enemies with a pillar of light on death.'],
  backstab: ['Backstab', 'Deal double damage to troops from behind.'],
  spines: ['Barbed Fan', 'Add two spines to each volley.'],
  poison: ['Venom', 'Poison living targets, dealing damage over time.'],
  sprint: ['Blood Scent', 'Move 50% faster in pursuit of wounded prey.'],
  execute: ['Execution', 'Finish off troops below 35% health in one bite. Siege engines and colossi are immune.'],
  interrupt: ['Interrupt', 'Interrupt the enemy’s attack windup.'],
  sweep: ['Heavy Swing', 'Strike and expose enemies next to the primary target.'],
  firstHit: ['Diving Strike', 'Dive faster and strike for 60 damage instead of 23 on landing.'],
  abduction: ['Abduction', 'Snatch a soldier as large as a Knight and drop it for 18 damage. Nearby enemies take 28 damage.'],
  ignite: ['Chain Reaction', 'A direct blast sets off up to five more nearby Demolition Demons with targets in reach.'],
  stone: ['Stonebreaker', 'Deal double damage on direct hits to stone walls and gates.'],
  swallow: ['Bottomless Bite', 'Swallow up to three small troops in one bite.'],
  feast: ['Feast', 'Digest in 2.5 s instead of 4 and recover 30 HP per enemy.'],
  hellfire: ['Hellfire', 'Widen and lengthen the cone of fire.'],
  burningGround: ['Burning Ground', 'Leave burning ground in the wake of Hellfire.'],
  fissures: ['Fissures', 'Open flaming cracks during Earthquake.'],
  gates: ['Infernal Gates', 'Harvest souls up to 165 px away instead of 100. Rapid kills open gates that release Imps.'],
} as const

export const spellTraits: Readonly<Record<string, readonly [string, string]>> = {
  'fireball.split': ['Split', 'Burst into three smaller fireballs on impact.'],
  'fireball.burningGround': ['Burning Ground', 'Leave a burning patch at the impact point.'],
  'shockWave.radius': ['Aftershock', 'A second wave scatters enemies out to 160 px after the first wave hits.'],
  'arrowStorm.density': ['Second Volley', 'Rain arrows a second time after a short pause.'],
  'giantsFist.shockwave': ['Shock Front', 'Scatter nearby enemies around the crushed target.'],
  'iceWall.strength': ['Glacier', 'Stop 30 shots instead of 10 and hold the line for 15 s instead of 6.'],
  'tornado.distance': ['Long Path', 'Travel 600 px instead of 260 at the same speed.'],
  'resurrection.radius': ['Undying Army', 'Raise troops within 250 px instead of 136. They fight for 50 s instead of 20.'],
  'armageddon.volley': ['Meteor Salvo', 'Choose one large meteor shower or three smaller showers at separate locations.'],
  'blackHole.ring': ['Event Horizon', 'Pull in troops and projectiles out to 1,200 px. Buildings outside the inner 600 px survive.'],
}

export const spellStatsLabels = {
  damage: ['Damage', ' HP'], healing: ['Healing', ' HP'], radius: ['Radius', ' px'],
  knockback: ['Knockback', ' px'], length: ['Length', ' px'], strength: ['Strength', ''],
  duration: ['Duration', ' s'], count: ['Raised troops', ''],
} as const

export const statNames = { damage: 'Damage', health: 'Maximum health', range: 'Reach', healing: 'Healing' }
export const hp = (n: number) => `${n} HP`
export const pixels = (n: number) => `${n} px`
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
