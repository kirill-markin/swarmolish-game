import type { Race, Tier } from '../content/races.ts'
import { head } from './crests.ts'
import { glowing, greatsword, silver } from './greatsword.ts'
import type { Brush } from './masonry.ts'
import { mantle, pauldron } from './plate.ts'

export function fallenGuard(brush: Brush, frame: number, race: Race, tier: Tier) {
  const drop = [0, 9, 21, 28, 27, 30][frame]
  mantle(brush, -3, -34 + drop / 2, 0, -1, 0)
  pauldron(brush, 8, -20 + drop / 2)
  greatsword(brush, { x: 7, y: -11 + drop / 3 }, { x: 34, y: -32 + drop }, race === 'demons' ? glowing : silver)
  head(brush, race, tier, -frame * 4, -37 + drop, -.7, .7)
}
