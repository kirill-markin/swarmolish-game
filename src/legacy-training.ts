import { isTrainingId, type Upgrade } from './content/training-ids.ts'

// V5 and V6 stored purchase IDs without prices. Only validated purchases from that tree can earn refunds.
const ranks: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'humans.worker': { woodDamage: 3, health: 3, torches: 1 },
  'humans.infantry': { limit: 4, shieldDurability: 3, health: 3, coverWidth: 3, lastStand: 1 },
  'humans.archer': { limit: 4, range: 3, firingRate: 3, fireArrows: 1, skyHunter: 1 },
  'humans.medic': { limit: 4, healing: 3, range: 3, secondAlly: 1, deathPulse: 1 },
  'humans.fast': { limit: 4, speed: 3, health: 3, chargeDamage: 3, knockback: 1, pierce: 1 },
  'humans.engineer': { limit: 4, breachDamage: 3, health: 3, roof: 1, silence: 1 },
  'humans.flier': { limit: 4, damage: 3, range: 3, firingRate: 3, fragments: 1, burningShots: 1 },
  'humans.legendary': { wings: 1, cleave: 1, sacredGround: 1, blind: 1, pillar: 1 },
  'demons.worker': { damage: 3, speed: 3, backstab: 1 },
  'demons.archer': { limit: 4, damage: 3, firingRate: 3, spines: 1, poison: 1 },
  'demons.fast': { limit: 4, speed: 3, damage: 3, sprint: 1, execute: 1 },
  'demons.infantry': { limit: 4, health: 3, armorDamage: 3, exposure: 3, interrupt: 1, sweep: 1 },
  'demons.flier': { limit: 4, speed: 3, damage: 3, firstHit: 1, abduction: 1 },
  'demons.engineer': { limit: 4, damage: 3, health: 3, blastRadius: 3, ignite: 1, stone: 1 },
  'demons.medic': { limit: 4, health: 3, capacity: 3, digestion: 3, swallow: 1, feast: 1 },
  'demons.legendary': { hellfire: 1, burningGround: 1, bloodHarvest: 1, fissures: 1, gates: 1 },
  fireball: { damage: 5, radius: 5, cooldown: 3, burningGround: 1, split: 1 },
  healing: { radius: 3, healing: 3 },
  shockWave: { radius: 3, knockback: 3 },
  arrowStorm: { density: 3, radius: 3 },
  giantsFist: { damage: 3, radius: 3 },
  iceWall: { length: 3, strength: 3, duration: 3 },
  protectiveDome: { radius: 3, strength: 3 },
  tornado: { radius: 3, distance: 3 },
  earthquake: { radius: 3, damage: 3 },
  portal: { radius: 3, duration: 3 },
  resurrection: { radius: 3, count: 3, duration: 3 },
  timeStop: { radius: 3, duration: 3 },
  armageddon: { count: 3, radius: 3 },
  blackHole: { radius: 3, duration: 3 },
  cataclysm: { radius: 3 },
  moonfall: { radius: 3 },
}

const merged: Readonly<Record<string, string>> = {
  'humans.infantry.health': 'shieldDurability',
  'humans.fast.speed': 'chargeDamage',
  'humans.engineer.health': 'roof',
  'humans.flier.range': 'fragments',
  'humans.legendary.sacredGround': 'cleave',
  'demons.infantry.exposure': 'sweep',
  'demons.flier.speed': 'firstHit',
  'demons.medic.digestion': 'feast',
  'demons.legendary.bloodHarvest': 'gates',
  'iceWall.duration': 'strength',
  'resurrection.duration': 'radius',
}

export function migrateTraining(id: string, purchases: ReadonlySet<string | number>): Upgrade | number | undefined {
  const parts = id.split('.')
  const step = parts.pop()!
  const stat = parts.pop()
  const owner = parts.join('.')
  if (!stat || !/^[1-5]$/.test(step) || !Object.hasOwn(ranks, owner) || !Object.hasOwn(ranks[owner], stat)) return
  const count = ranks[owner][stat]
  if (+step > count) return
  if (isTrainingId(id)) return id
  // Prefer an explicitly purchased replacement regardless of the order of the two purchases.
  const replacement = merged[owner + '.' + stat]
  if (replacement && step === '1') {
    const target = owner + '.' + replacement + '.1'
    if (isTrainingId(target) && !purchases.has(target)) return target
  }
  return count === 1 ? 3 : [1, 2, 3, 5, 8][+step - 1]
}
