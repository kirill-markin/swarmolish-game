import { biomeFor } from '../../content/biomes.ts'
import type { Location } from '../../generation/campaign-base.ts'
import { raceName } from './content.ts'
import { formatNumber } from './format.ts'

export const atlasControls = 'Use WASD, arrow keys or a middle mouse drag to pan. On a touchscreen or trackpad, slide two fingers to pan. Pinch or use the mouse wheel to zoom. Home shows all captured settlements or the capital before your first capture.'
export const needFireball = 'Buy Fireball before drawing soldiers near enemy settlements.'
export const homeLabel = 'Return home'
export const zoomOutLabel = 'Zoom out'
export const zoomInLabel = 'Zoom in'
export const showKingdom = 'Show your kingdom'
export const returnTo = (capital: string) => 'Return to ' + capital

export function mapLevel(level: number, capacity?: number) {
  return capacity === undefined ? formatNumber(level) : formatNumber(level) + '/' + formatNumber(capacity)
}

export function settlementLabel(site: Location, kind: Location['kind'] | 'Clearing', taken: boolean, capacity: number | undefined, level?: number) {
  const ruins = taken && !site.town
  const title = site.name + ' · ' + (ruins ? 'Ruins' : kind)
  const rating = level === undefined ? '' : ' · Level ' + formatNumber(level)
  const potential = capacity === undefined ? '' : ' · Build up to level ' + formatNumber(capacity)
  const race = ruins ? '' : ' · ' + raceName(site.town?.race ?? site.race)
  const state = taken ? 'Manage in My Kingdom' : 'Zoom in to draw troops'
  return title + rating + potential + race + ' · ' + biomeFor(site.biome).name + ' · ' + state
}

export const wizardDestination = 'Drag to change destination. Shift-drag to add a stop.'
export const wizardMove = 'Drag to move your wizard'
export const wizardName = 'Wizard'
export const wizardUnreachable = 'Your wizard needs a reachable spot on land.'
export const wizardStopLimit = (limit: number) => `Your wizard can have up to ${formatNumber(limit)} destinations.`

export const pausedBanner = 'Paused'
export const playLabel = 'Play'
export const pauseLabel = 'Pause'
