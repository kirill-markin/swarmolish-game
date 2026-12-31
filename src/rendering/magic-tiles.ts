import { directions } from './troop.ts'

// The rest of the ability strip is shared between both armies at both detail levels.
export const spineSize = 16
export const spineX = 1728
export const boulderX = spineX + spineSize * directions
export const sigilSize = 48
export const sigils = [
  'fire', 'grace', 'ice', 'gold', 'void', 'warn', 'flame', 'shard', 'stone', 'fist', 'dome', 'vortex',
  'clock', 'heal', 'gate', 'star', 'crack', 'magma', 'powder', 'beam', 'blood', 'heart', 'moon', 'eclipse',
  'cloud', 'meteor', 'soul', 'spark', 'glacier', 'wave', 'gulp', 'pause', 'judgment', 'bolt', 'spout',
] as const
export type Sigil = typeof sigils[number]
export const sigilX = Object.fromEntries(sigils.map((kind, i) => [kind, boulderX + 24 + i * sigilSize])) as Record<Sigil, number>
