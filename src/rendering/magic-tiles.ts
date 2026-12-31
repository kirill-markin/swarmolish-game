import { directions } from './troop.ts'

// The rest of the ability strip is shared between both armies at both detail levels.
export const spineSize = 16
export const spineX = 1728
export const boulderX = spineX + spineSize * directions
export const sigilSize = 48
export const groundOffset = .21
export const indicators = ['fire', 'grace', 'ice', 'gold', 'void', 'warn', 'star'] as const
// Source order in the painted sheet. Summoning and breach use the pulse strip.
export const magicCells = [
  'fireball', 'healing', 'shockWave', 'arrowStorm', 'giantsFist', 'iceWall', 'protectiveDome', 'tornado',
  'earthquake', 'portal', 'resurrection', 'timeStop', 'presence', 'judgment', 'sacredGround', 'pillar',
  'quake', 'hellfire', 'fireTrail', 'fissures', 'harvest', 'infernalGate', 'phoenix', 'soulHarvest',
  'bloodSacrifice', 'beam', 'lava', 'fall', 'wideBrush', 'sappers', 'powder', 'gulp', 'pause', 'flight',
] as const
export const sigils = [...indicators, ...magicCells.filter(kind => kind !== 'wideBrush' && kind !== 'sappers')]
export type Sigil = typeof sigils[number]
export const sigilX = Object.fromEntries(sigils.map((kind, i) => [kind, boulderX + 24 + i * sigilSize])) as Record<Sigil, number>
