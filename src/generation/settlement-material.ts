import type { GameMode } from '../game-mode.ts'
import type { Location, WorldLayout } from './campaign-base.ts'

export function woodenBuildings(kind: Location['kind'], tier: number, layout: WorldLayout, mode: GameMode) {
  return tier <= 5 || mode === 'campaign' && layout >= 13 && (kind === 'Farmstead' || kind === 'Village')
}
