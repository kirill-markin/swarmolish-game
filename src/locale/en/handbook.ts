import { materialNames } from './content.ts'
import { biomeFor } from '../../content/biomes.ts'
import type { SiteTactic } from '../../content/buildings.ts'
import { nativeBonusPercent } from '../../content/homeland.ts'
import type { MaterialRecipe } from '../../content/materials.ts'
import { races, type Race } from '../../content/races.ts'
import type { SiteEffect } from '../../world.ts'

export const missingEntry = 'This settlement left the active area. Move back and inspect it again.'
export const number = (value: number) => String(Math.round(value * 100) / 100)
export const distance = (value: number) => number(value) + ' px'
export const seconds = (value: number) => number(value) + ' s'
export const speed = (value: number) => distance(value) + '/s'
export const health = (value: number) => number(value) + ' HP'
export const deployment = (count: number, limit: number) => `${count}/${limit}`
export const durability = (current: number, max: number) => `${number(current)} / ${number(max)}`
export const category = (race: string, label: string) => `${race} · ${label}`
export const comparison = (start: string, actual: string, side: 'player' | 'settlement') =>
  `${start} → ${actual} ${side === 'player' ? 'trained' : 'here'}`
const movementKinds = { flight: 'flight', ground: 'ground', mounted: 'mounted' }
export const movementSpeed = (kind: keyof typeof movementKinds, speed: string) => `${movementKinds[kind]} · ${speed}`
export const tiers = { common: 'common', epic: 'epic', legendary: 'legendary' }
export const power = (index: number) => `Power ${index}`
export const readyIn = (remaining: number) => `Ready in ${remaining} s`
export const activeFor = (remaining: number) => `Active · ${remaining} s left`
export const trainingLeft = (remaining: number) => `Training · ${remaining} s left`
export const recruitedAt = (building: string) => `Recruited at ${building}`
export { materialNames }
export const buildingMaterial = (recipe: MaterialRecipe) => `${materialNames[recipe]} building`
export const wallMaterial = (recipe: MaterialRecipe) => `${materialNames[recipe]} wall`
export const powerDamage = (index: number) => `Power ${index} damage per target`
export const burnDescription = (damage: string, ticks: number, seconds: string, pulses: number) =>
  `Wooden buildings take ${damage} every ${seconds} s (${ticks} ticks) for ${pulses} pulses. More hits refresh the burn without delaying the next pulse.`

export const tacticJobs: Record<SiteTactic, string> = {
  beam: 'Swarm the tower. Its beam grows stronger on a single target.',
  magma: 'Fly over the lava pools left by each shell.',
  collapse: 'Fires at troops and fliers from afar. Crushes either side when it falls.',
  explosive: 'Explodes when destroyed. The blast damages nearby buildings and can ignite wood.',
}

export const siteEffectLabels: Record<SiteEffect['kind'], string> = {
  beam: 'Beam locked on target',
  lava: 'Burning ground',
  fall: 'Tower falling',
  explosion: 'Chain explosion',
}

export const maxHP = 'Max HP'
export const bodyClass = 'Body class'
export const light = 'Light'
export const nativeTerrain = 'Native terrain'
export function terrainName(race: Race, active: boolean | undefined): string {
  const name = biomeFor(races[race].homeland).name
  return active === undefined ? name : `${name} · ${active ? 'Active' : 'Inactive'}`
}
export const terrainBonus = 'On native terrain'
export const terrainProtection = `−${nativeBonusPercent}% damage from direct hits`
export const terrainCombat = `+${nativeBonusPercent}% direct attack damage · ${terrainProtection}`
export const movement = 'Movement'
export const heal = 'Heal'
export const shot = 'Shot'
export const sweep = 'Sweep'
export const strike = 'Strike'
export const damage = 'Damage'
export const none = 'None'
export const targets = 'Targets'
export const nominalWallDamage = 'Base wall damage'
export const minimumRange = 'Minimum range'
export const sweepRadius = 'Sweep radius'
export const summonCooldown = 'Summon cooldown'
export const slotRecovery = 'Slot cooldown per death'
export const recoveringSlots = 'Slots on cooldown'
export const nextSlot = 'Next slot returns in'
export const position = 'Position'
export const airborne = 'Airborne'
export const onTheGround = 'On the ground'
export const deployedWorldwide = 'Deployed worldwide'
export const unlimited = 'Unlimited'
export const cooldownRemaining = 'Cooldown remaining'
export const ready = 'Ready'
export const patrol = 'Patrol'
export const startingPost = 'Starting post'
export const assignment = 'Assignment'
export const tier = 'Tier'
export const cooldown = 'Cooldown'
export const duration = 'Duration'
export const radius = 'Radius'
export const length = 'Length'
export const travel = 'Travel'
export const troopLimit = 'Troop limit'
export const healing = 'Healing'
export const knockback = 'Knockback'
export const targeting = 'Targeting'
export const aimOnMap = 'Aim at any zoom. Check the impact area first.'
export const friendlyFire = 'Friendly fire'
export const friendlyFireWarning = 'Your troops can die. The wizard survives.'
export const status = 'Status'
export const charges = 'Charges'
export const spell = 'Spell'
export const battery = 'Fires over walls and at point-blank range. Spread out.'
export const healingSite = 'Heals nearby defenders. Focus your attacks.'
export const repair = 'Repairs nearby structures up to each one’s limit.'
export const reserve = 'Destroy it to stop reinforcements during an alarm.'
export const volley = 'Cover siege crews against incoming volleys.'
export const civilian = 'Unarmed. Destroy it to capture the settlement.'
export const hp = 'HP'
export const material = 'Material'
export const fortifications = 'Fortifications'
export const collapse = 'The keep walls fall with this building.'
export const fieldEffect = 'Field effect'
export const shellRange = 'Shell range'
export const blastRadius = 'Blast radius'
export const shellDamage = 'Shell damage'
export const reload = 'Reload'
export const idle = 'Idle'
export const waitingForAClearExit = 'Waiting for a clear exit'
export const recruit = 'Recruit'
export const trainingTime = 'Training time'
export const production = 'Production'
export const deployed = 'Deployed'
export const reinforcements = 'Reinforcements'
export const trainingContinues = 'Unlimited wartime recruits. Deployed guards fight on if this building falls.'
export const supportRange = 'Support range'
export const building = 'Building'
export const keepGate = 'Keep gate'
export const rampart = 'Rampart'
export const outpostGate = 'Outpost gate'
export const outpostArchers = 'Outpost archers'
export const outpostWall = 'Outpost wall'
export const wallArchers = 'Wall archers'
export const wardGate = 'Ward gate'
export const wardWall = 'Ward wall'
export const mainGate = 'Main gate'
export const sideGate = 'Side gate'
export const cityWall = 'City wall'
export const gateposts = 'Gateposts'
export const enclosure = 'Enclosure'
export const breached = 'Breached'
export const protectedFromDrawing = 'Protected from drawing'
export const stoneDoors = 'Stone doors'
export const woodenDoors = 'Wooden doors'
export const destroyed = 'Destroyed'
export const open = 'Open'
export const closed = 'Closed'
export const fallen = 'Troops can pass through the gap.'
export const stoneDefense = 'Use siege troops on stone doors. Defenders can pass through closed doors.'
export const gateDefense = 'Doors close during attacks. Defenders can still pass. Break the doors to enter.'
export const wallDefense = 'Blocks ground troops and arrows. Breach from open ground to draw inside.'
export const defense = 'Defense'
export const defenderUnavailable = 'Defender unavailable'
export const settlementDefender = 'Settlement defender'
export const yourGarrison = 'Your garrison'
export const defenderLeft = 'This defender left the battlefield before it paused.'
export const troopUnavailable = 'Troop unavailable'
export const yourArmy = 'Your army'
export const troopLeft = 'This troop left the battlefield before it paused.'
export const learnedSkill = 'Active skill · Learned'
export const casualties = 'Casualties'
export const recallCasualties = 'Recall adds no losses.'
export const summons = 'Summons'
export const recallCooldown = 'Recall does not reset summon cooldowns.'
export const troopSplash = 'Ground splash'
export const fireCone = 'Full cone before terrain and shields. Excludes the quake.'
export const beforeShields = 'Before terrain, shields and other effects.'
export const lightAttackers = 'Light attackers'
export const armoredAttackers = 'Armored attackers'
export const walls = 'Walls'
export const ignition = 'Ignition'
export const garrisonDamagePerArrow = 'Damage from one arrow before terrain and shields.'
