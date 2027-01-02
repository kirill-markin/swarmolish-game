import { iceBoulders, type Sigil } from './magic-tiles.ts'

// The largest trained cast at inspection density determines each page's grid.
// Keep short, unrelated bursts on separate pages so aiming only warms one cast.
export const spellPages = {
  'spell-ice': { scale: 6, cells: iceBoulders },
  'spell-healing': { scale: 24, cells: ['healing'] },
  'spell-resurrection': { scale: 24, cells: ['resurrection'] },
  'spell-dome': { scale: 36, cells: ['protectiveDome'] },
  'spell-shock': { scale: 36, cells: ['shockWave'] },
  'spell-quake': { scale: 28, cells: ['earthquake'] },
  'spell-tornado': { scale: 20, cells: ['tornado'] },
  'spell-arrows': { scale: 26, cells: ['arrowStorm'] },
  'spell-impact': { scale: 12, cells: ['fireball', 'giantsFist', 'timeStop'] },
  'spell-gates': { scale: 12, cells: ['portal', 'presence', 'lava', 'infernalGate'] },
  'spell-pillar': { scale: 18, cells: ['pillar'] },
  'spell-rupture': { scale: 14, cells: ['quake', 'fissures'] },
  'spell-phoenix': { scale: 12, cells: ['phoenix'] },
  'spell-breath': { scale: 6, cells: ['hellfire', 'fireTrail', 'flight', 'star'] },
} as const satisfies Record<string, { scale: number, cells: readonly Sigil[] }>
