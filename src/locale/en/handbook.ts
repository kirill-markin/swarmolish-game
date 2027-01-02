import { biomeFor } from '../../content/biomes.ts'
import type { SiteTactic } from '../../content/buildings.ts'
import { nativeBonusPercent } from '../../content/homeland.ts'
import type { MaterialRecipe } from '../../content/materials.ts'
import { races, type Race } from '../../content/races.ts'
import type { SiteEffect } from '../../world.ts'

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
export const readyIn = (remaining: number) => `${remaining} s to ready`
export const activeFor = (remaining: number) => `Active · ${remaining} s left`
export const trainingLeft = (remaining: number) => `Training · ${remaining} s left`
export const recruitedAt = (building: string) => `Recruited at ${building}`
export const volleyStats = (shots: number, range: number, interval: string) =>
  `${shots} per volley · ${distance(range)} range · every ${interval}`
export const materialNames = { wood: 'Wood', stone: 'Stone' } satisfies Record<MaterialRecipe, string>
export const buildingMaterial = (recipe: MaterialRecipe) => `${materialNames[recipe]} building`
export const wallMaterial = (recipe: MaterialRecipe) => `${materialNames[recipe]} wall`
export const immune = '0 HP · Immune'
export const powerDamage = (index: number) => `Power ${index} damage per target`
export const burnDescription = (damage: string, ticks: number, seconds: string, pulses: number) =>
  `Wood buildings only. One isolated hit starts a burn that deals ${damage} every ${ticks} ticks (${seconds} s) for ${pulses} pulses. Hits while it burns refresh the duration and keep the existing pulse cadence.`

const attacks = { colossi: 'colossi', siege: 'siege attacks', arrows: 'arrows', melee: 'melee attacks' }

export function attackDescription(kinds: (keyof typeof attacks)[], ignition: boolean) {
  const direct = kinds.length ? 'Direct damage from ' + kinds.map(kind => attacks[kind]).join(', ') + '.' : 'Direct attacks are resisted.'
  return direct + (ignition ? ' Fire can spread to this building.' : '')
}

export const tacticJobs: Record<SiteTactic, string> = {
  beam: 'The beam grows stronger while it holds one target. Send a swarm to divide its attention.',
  magma: 'Bombards ground troops and leaves pools of lava. Spread out or fly over the impact.',
  collapse: 'Shoots ground troops and fliers at long range. The falling tower crushes troops on both sides.',
  explosive: 'An explosion on destruction can damage nearby buildings and ignite wooden roofs.',
}

export const siteEffectLabels: Record<SiteEffect['kind'], string> = {
  beam: 'Beam locked on target',
  lava: 'Burning ground',
  fall: 'Tower falling',
  explosion: 'Chain explosion',
}

export const maxHP = 'Max HP'
export const bodyClass = 'Body class'
export const armored = 'Armored · Resists arrows, blades and cleaves. Knights and Crushers hit harder.'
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
export const healingRange = 'Healing range'
export const attackRange = 'Attack range'
export const healInterval = 'Heal interval'
export const attackInterval = 'Attack interval'
export const damage = 'Damage'
export const none = 'None'
export const healingPerCast = 'Healing per cast'
export const targets = 'Targets'
export const groundAndAirborne = 'Ground and airborne'
export const groundOnly = 'Ground only'
export const nominalDamagePerAttack = 'Nominal damage per attack'
export const nominalDamagePerHit = 'Nominal damage per hit'
export const nominalWallDamage = 'Nominal wall damage'
export const minimumRange = 'Minimum range'
export const sweepRadius = 'Sweep radius'
export const summonCooldown = 'Summon cooldown'
export const slotRecovery = 'Slot cooldown per death'
export const recoveringSlots = 'Slots on cooldown'
export const nextSlot = 'Next slot returns in'
export const currentHP = 'Current HP'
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
export const meteors = 'Meteors'
export const troopLimit = 'Troop limit'
export const healing = 'Healing'
export const knockback = 'Knockback'
export const strength = 'Strength'
export const targeting = 'Targeting'
export const aimOnMap = 'Zoom freely while aiming. Check the impact area before casting.'
export const friendlyFire = 'Friendly fire'
export const friendlyFireWarning = 'Your troops can die. The wizard survives.'
export const status = 'Status'
export const charges = 'Charges'
export const spell = 'Spell'
export const battery = 'Fires over walls, even at its own base. Spread out to limit damage from each blast.'
export const healingSite = 'Heals nearby defenders. Concentrate damage to overwhelm it.'
export const repair = 'Repairs nearby structures until their repair budgets run out.'
export const reserve = 'Sends reinforcements during an alarm. Destroy it to stop training.'
export const volley = 'Fires volleys at approaching troops. Protect siege crews as they close in.'
export const civilian = 'Unarmed civilian building. Destroy it to claim this settlement.'
export const hp = 'HP'
export const material = 'Material'
export const fortifications = 'Fortifications'
export const collapse = 'The remaining walls collapse when this stronghold falls.'
export const fieldEffect = 'Field effect'
export const garrison = 'Garrison'
export const garrisonTargets = 'Garrison targets'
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
export const trainingContinues = 'There is no limit on wartime recruits. Deployed defenders fight on if this site falls.'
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
export const fallen = 'This section has fallen. Troops can pass through the gap.'
export const stoneDefense = 'Defenders can pass through closed stone doors. Use siege troops to breach them.'
export const gateDefense = 'The doors close during an attack. Defenders can still pass through. Break the doors to force a way in.'
export const wallDefense = 'Ground troops and arrows need a gap to get through. Breach a section from accessible ground to draw in the adjoining district.'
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
export const recallCasualties = 'Recalled troops do not count as losses.'
export const summons = 'Summons'
export const recallCooldown = 'Recalling a deployed troop keeps its summon cooldown.'
export const damagePerTarget = 'Damage per target'
export const troopSplash = 'Splash on nearby ground troops'
export const fireCone = 'Full fire cone before terrain and shields. Excludes the initial quake.'
export const beforeShields = 'Before terrain, shields and other combat effects.'
export const lightDefenders = 'Light defenders'
export const lightAttackers = 'Light attackers'
export const armoredDefenders = 'Armored defenders'
export const armoredAttackers = 'Armored attackers'
export const walls = 'Walls'
export const cannotStrikeWalls = 'Cannot strike walls'
export const ignition = 'Ignition'
export const garrisonDamagePerArrow = 'Garrison damage per arrow'
export const effectiveAttacks = 'Effective attacks'
