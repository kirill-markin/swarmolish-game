import { stepMs } from './world-core.ts'
import { blockPercent, marchBonus, rangeBonus, shotTicks, swingTicks, type Ability, type Spell, type Upgrade } from './progression.ts'

const timeSaved = (ticks: number) => `${Math.round(ticks * stepMs)} ms`

export const abilityLabels = {
  shieldWall: { name: 'Shield wall', effect: 'Each infantry soldier survives one lethal hit.' },
  fireArrows: { name: 'Fire arrows', effect: 'Arrows ignite wooden buildings only.' },
  multishot: { name: 'Multishot', effect: 'Archers shoot a second enemy in range.' },
  lastBlast: { name: 'Last blast', effect: 'Fallen infantry explode, damaging nearby enemies.' },
  sappers: { name: 'Sappers', effect: 'Breaking a wall brings down adjacent sections.' },
  deadeye: { name: 'Deadeye', effect: 'Arrows deal double damage to guards.' },
  siegecraft: { name: 'Siegecraft', effect: 'Troop attacks deal 50% more damage to buildings.' },
  reserves: { name: 'Reserves', effect: 'Hold still to summon a wider line of troops.' },
} satisfies Record<Ability, { name: string, effect: string }>

export const upgrades = {
  swords: { name: 'Sword drill', effect: 'Time saved per infantry attack', value: (r: number) => timeSaved(-swingTicks(0, r)) },
  shields: { name: 'Iron shields', effect: 'Hits blocked by infantry', value: (r: number) => `${blockPercent(r)}%` },
  volley: { name: 'Quick draw', effect: 'Time saved per archer shot', value: (r: number) => timeSaved(-shotTicks(0, r)) },
  longbows: { name: 'Longbows', effect: 'Archer siege range', value: (r: number) => `+${rangeBonus(r)} px` },
  march: { name: 'Forced march', effect: 'Army movement speed', value: (r: number) => `+${marchBonus(r)}%` },
} satisfies Record<Upgrade, { name: string, effect: string, value: (rank: number) => string }>

export const spells = {
  haste: { name: 'Haste', effect: 'Your troops run and fly 50% faster.' },
  aegis: { name: 'Aegis', effect: 'Your army is immune to damage while the spell is active.' },
  fury: { name: 'Fury', effect: 'Doubles direct troop attack damage when the hit lands while Fury is active.' },
} satisfies Record<Spell, { name: string, effect: string }>
