import { unit, unitCatalogs, type UnitArt } from './units.ts'
import type { Race } from './races.ts'
import type { Spell } from './spells.ts'

type Track = Readonly<Record<string, number>>

export const unitTracks = {
  humans: {
    worker: { woodDamage: 3, health: 3, torches: 1 },
    infantry: { shieldDurability: 3, health: 3, coverWidth: 3, lastStand: 1 },
    archer: { range: 3, firingRate: 3, fireArrows: 1, skyHunter: 1 },
    medic: { healing: 3, range: 3, secondAlly: 1, deathPulse: 1 },
    fast: { speed: 3, health: 3, chargeDamage: 3, knockback: 1, pierce: 1 },
    engineer: { breachDamage: 3, health: 3, roof: 1, silence: 1 },
    flier: { damage: 3, range: 3, firingRate: 3, fragments: 1, burningShots: 1 },
    legendary: { wings: 1, cleave: 1, sacredGround: 1, blind: 1, pillar: 1 },
  },
  demons: {
    worker: { damage: 3, speed: 3, backstab: 1 },
    archer: { damage: 3, firingRate: 3, spines: 1, poison: 1 },
    fast: { speed: 3, damage: 3, sprint: 1, execute: 1 },
    infantry: { health: 3, armorDamage: 3, exposure: 3, interrupt: 1, sweep: 1 },
    flier: { speed: 3, damage: 3, firstHit: 1, abduction: 1 },
    engineer: { damage: 3, health: 3, blastRadius: 3, ignite: 1, stone: 1 },
    medic: { health: 3, capacity: 3, digestion: 3, swallow: 1, feast: 1 },
    legendary: { hellfire: 1, burningGround: 1, bloodHarvest: 1, fissures: 1, gates: 1 },
  },
} as const satisfies Record<Race, Record<UnitArt, Track>>

export const spellTracks = {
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
} as const satisfies Record<Spell, Track>

export type Upgrade = `${string}.${number}`

export function isTrainingId(id: string): id is Upgrade {
  const parts = id.split('.')
  const step = parts.pop()!
  const stat = parts.pop()
  if (!stat || !/^[1-5]$/.test(step)) return false
  const [owner, art] = parts
  if (parts.length === 2 && Object.hasOwn(unitTracks, owner)) {
    const roster = unitTracks[owner as Race]
    if (!Object.hasOwn(roster, art)) return false
    if (stat === 'limit') {
      const spec = unitCatalogs[owner as Race].bySlot.get(unit[art as UnitArt])
      return +step < (spec?.summonLimits?.length ?? 0)
    }
    return +step <= (roster[art as UnitArt] as Track)[stat]
  }
  return parts.length === 1 && Object.hasOwn(spellTracks, owner) && +step <= (spellTracks[owner as Spell] as Track)[stat]
}
