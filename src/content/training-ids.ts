import { unit, unitCatalogs, type UnitArt } from './units.ts'
import type { Race } from './races.ts'
import type { Spell } from './spells.ts'

type Track = Readonly<Record<string, number>>

export const unitTracks = {
  humans: {
    worker: { woodDamage: 1, health: 1, torches: 1 },
    infantry: { shieldDurability: 1, coverWidth: 1, lastStand: 1 },
    archer: { range: 1, firingRate: 1, fireArrows: 1, skyHunter: 1 },
    medic: { healing: 1, range: 1, secondAlly: 1, deathPulse: 1 },
    fast: { health: 1, chargeDamage: 1, knockback: 1, pierce: 1 },
    engineer: { breachDamage: 1, roof: 1, silence: 1 },
    flier: { damage: 1, fragments: 1, burningShots: 1 },
    legendary: { wings: 1, cleave: 1, blind: 1, pillar: 1 },
  },
  demons: {
    worker: { damage: 1, speed: 1, backstab: 1 },
    archer: { damage: 1, spines: 1, poison: 1 },
    fast: { sprint: 1, execute: 1, leap: 1 },
    infantry: { health: 1, armorDamage: 1, interrupt: 1, sweep: 1 },
    flier: { firstHit: 1, abduction: 1, takeoff: 1 },
    engineer: { health: 1, blastRadius: 1, ignite: 1, stone: 1 },
    medic: { capacity: 1, swallow: 1, feast: 1 },
    legendary: { hellfire: 1, burningGround: 1, fissures: 1, gates: 1 },
  },
} as const satisfies Record<Race, Record<UnitArt, Track>>

export const spellTracks = {
  fireball: { damage: 1, radius: 1, burningGround: 1, split: 1 },
  healing: { radius: 1, healing: 1 },
  shockWave: { radius: 1, knockback: 1 },
  arrowStorm: { density: 1, radius: 1 },
  giantsFist: { damage: 1, shockwave: 1 },
  iceWall: { length: 1, strength: 1 },
  protectiveDome: { radius: 1, strength: 1 },
  tornado: { radius: 1, distance: 1 },
  earthquake: { radius: 1, damage: 1 },
  portal: { radius: 1, duration: 1 },
  resurrection: { radius: 1, count: 2 },
  timeStop: { radius: 1, duration: 1 },
  armageddon: { volley: 1 },
  blackHole: { ring: 1 },
  cataclysm: { radius: 1 },
  moonfall: { radius: 1 },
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
