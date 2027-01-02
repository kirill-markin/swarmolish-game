import { directions } from './troop.ts'

// The rest of the ability strip is shared between both armies at both detail levels.
export const spineSize = 16
const spineX = 1728, spineColumns = directions / 2
export function spineTile(dir: number) {
  return { u: spineX + dir % spineColumns * spineSize, v: Math.floor(dir / spineColumns) * spineSize }
}
export const boulderX = spineX + spineSize * spineColumns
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
export const iceBoulders = ['iceWall', 'iceCrag', 'icePeak'] as const
export const sigils = [...indicators, ...magicCells.filter(kind => kind !== 'wideBrush' && kind !== 'sappers' && kind !== 'iceWall'), ...iceBoulders]
export type Sigil = typeof sigils[number]
export const sigilX = Object.fromEntries(sigils.map((kind, i) => [kind, boulderX + 24 + i * sigilSize])) as Record<Sigil, number>

// Large fields reuse the same 48px logical addresses at every zoom.
export const greatSpellScale = 12
export const greatSpells = ['protectiveDome', 'shockWave', 'earthquake', 'tornado'] as const
export const moteSize = 16
export const motes = ['ember', 'rock', 'shard', 'leaf', 'cross', 'jewel', 'glint', 'feather'] as const
export type Mote = typeof motes[number]
export const moteX = Object.fromEntries(motes.map((name, i) => [name, sigilX.fire + i * moteSize])) as Record<Mote, number>
