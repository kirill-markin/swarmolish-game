import { unit, unitFor } from './content/units.ts'
import { blockPercent, marchBonus, rangeBonus, shotTicks, swingTicks, type Ability, type Spell, type Upgrade } from './progression.ts'

const [sword] = unitFor('humans', unit.infantry).powers
const [bow] = unitFor('humans', unit.archer).powers

export const abilityLabels = {
  shieldWall: { name: 'Shield wall', effect: 'Each infantry soldier survives one lethal hit.' },
  fireArrows: { name: 'Fire arrows', effect: 'Arrows set keeps and towers on fire.' },
  multishot: { name: 'Multishot', effect: 'Archers shoot a second enemy in range.' },
  lastBlast: { name: 'Last blast', effect: 'Fallen infantry explode, damaging nearby enemies.' },
  sappers: { name: 'Sappers', effect: 'Breaking a wall brings down adjacent sections.' },
  deadeye: { name: 'Deadeye', effect: 'Arrows deal double damage to guards.' },
  siegecraft: { name: 'Siegecraft', effect: 'Troop attacks deal 50% more damage to buildings.' },
  reserves: { name: 'Reserves', effect: 'Hold still to summon a wider line of troops.' },
} satisfies Record<Ability, { name: string, effect: string }>

export const upgrades = {
  swords: { name: 'Sword drill', effect: 'Infantry attack speed', value: (r: number) => `+${Math.round(100 * sword.ticks / swingTicks(sword.ticks, r) - 100)}%` },
  shields: { name: 'Iron shields', effect: 'Hits blocked by infantry', value: (r: number) => `${blockPercent(r)}%` },
  volley: { name: 'Quick draw', effect: 'Archer fire rate', value: (r: number) => `+${Math.round(100 * bow.ticks / shotTicks(bow.ticks, r) - 100)}%` },
  longbows: { name: 'Longbows', effect: 'Archer siege range', value: (r: number) => `+${rangeBonus(r)}` },
  march: { name: 'Forced march', effect: 'Army movement speed', value: (r: number) => `+${marchBonus(r)}%` },
} satisfies Record<Upgrade, { name: string, effect: string, value: (rank: number) => string }>

export const spells = {
  haste: { name: 'Haste', effect: 'Your troops run and fly 50% faster.' },
  aegis: { name: 'Aegis', effect: 'Your army is immune to damage while the spell is active.' },
  fury: { name: 'Fury', effect: 'Doubles direct troop attack damage when the hit lands while Fury is active.' },
} satisfies Record<Spell, { name: string, effect: string }>
