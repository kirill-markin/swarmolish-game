import { unit, unitFor } from './content/units.ts'
import { blockPercent, marchBonus, rangeBonus, shotTicks, swingTicks, type Spell, type Upgrade } from './progression.ts'

const [sword] = unitFor('humans', unit.infantry).powers
const [bow] = unitFor('humans', unit.archer).powers

export const upgrades = {
  swords: { name: 'Sword drill', effect: 'Infantry attack speed', value: (r: number) => `+${Math.round(100 * sword.ticks / swingTicks(sword.ticks, r) - 100)}%` },
  shields: { name: 'Iron shields', effect: 'Hits blocked by infantry', value: (r: number) => `${blockPercent(r)}%` },
  volley: { name: 'Quick draw', effect: 'Archer fire rate', value: (r: number) => `+${Math.round(100 * bow.ticks / shotTicks(bow.ticks, r) - 100)}%` },
  longbows: { name: 'Longbows', effect: 'Archer siege range', value: (r: number) => `+${rangeBonus(r)}` },
  march: { name: 'Forced march', effect: 'Army movement speed', value: (r: number) => `+${marchBonus(r)}%` },
} satisfies Record<Upgrade, { name: string, effect: string, value: (rank: number) => string }>

export const spells = {
  haste: { name: 'Haste', effect: 'Troops run 50% faster.' },
  aegis: { name: 'Aegis', effect: 'Your army takes no damage.' },
  fury: { name: 'Fury', effect: 'Troop attacks deal double damage.' },
} satisfies Record<Spell, { name: string, effect: string }>
