import { biomeFor } from '../../content/biomes.ts'
import type { MaterialRecipe } from '../../content/materials.ts'
import type { Location } from '../../generation/campaign-base.ts'
import { materialNames, raceName } from './content.ts'
import { formatNumber } from './format.ts'

export const atlasControls = 'Use WASD, arrow keys or a middle mouse drag to pan. On a touchscreen or trackpad, slide two fingers to pan. Pinch or use the mouse wheel to zoom. Once free zoom unlocks, Home centers the map on your wizard. Zoom in a little to see troops.'
export const needFireball = 'Buy Fireball before drawing soldiers near enemy settlements.'
export const homeLabel = 'Return home'
export const zoomOutLabel = 'Zoom out'
export const zoomInLabel = 'Zoom in'
export const showWizard = 'Center on your wizard'
export const battleInProgress = 'Battle in progress'
export const wizardUnderAttack = 'Your wizard is under attack!'

export function mapLevel(level: number, capacity?: number) {
  return capacity === undefined ? formatNumber(level) : formatNumber(level) + '/' + formatNumber(capacity)
}

export const mapReward = (points: number) => `+${formatNumber(points)}`
export const capturePreview = (name: string, points: number) =>
  `${name} · ${mapReward(points)} upgrade ${points === 1 ? 'point' : 'points'} if taken next by assault`

export function settlementLabel(site: Location, kind: Location['kind'] | 'Clearing', taken: boolean, capacity: number | undefined,
  level?: number, points?: number, materials?: readonly MaterialRecipe[]) {
  const ruins = taken && !site.town
  const title = site.name + ' · ' + (ruins ? 'Ruins' : kind)
  const rating = level === undefined ? '' : ' · Level ' + formatNumber(level)
  const construction = materials?.length ? ' · ' + materials.map(recipe => materialNames[recipe]).join(' and ') : ''
  const potential = capacity === undefined ? '' : ' · Build up to level ' + formatNumber(capacity)
  const race = ruins ? '' : ' · ' + raceName(site.town?.race ?? site.race)
  const state = taken ? 'View in My Kingdom' : 'Zoom in to draw troops'
  const heading = points ? capturePreview(title + rating, points) : title + rating
  return heading + construction + potential + race + ' · ' + biomeFor(site.biome).name + ' · ' + state
}

export const cancelMove = 'Cancel destination selection'
export const wizardDestination = 'Drag to change destination. Shift-drag to add a stop.'
export const wizardMove = 'Drag to move your wizard'
export const wizardName = 'Wizard'
export const wizardUnreachable = 'Your wizard needs a reachable spot on land.'
export const wizardStopLimit = (limit: number) => `Your wizard can have up to ${formatNumber(limit)} destinations.`

export const pausedBanner = 'Paused'
export const playLabel = 'Play'
export const pauseLabel = 'Pause'
