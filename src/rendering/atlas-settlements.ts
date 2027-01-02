import { markersResource } from '../locale/en/loading.ts'
import type { Location } from '../generation/campaign.ts'
import atlas from '../generated/settlements.webp.ts'
import { lazy } from '../lazy.ts'

export const settlementColumns: Record<Location['kind'], number> = {
  Farmstead: 0, Village: 1, Town: 2, City: 3, Outpost: 4, Castle: 5, Stronghold: 6, Fortress: 7, Citadel: 8, Metropolis: 9,
}

export const settlementSheet = `url("${atlas}")`

export const warmMarkers = lazy(markersResource, async () => {
  const image = new Image()
  image.src = atlas
  await image.decode()
  return image
})

export function marker({ kind, race }: Pick<Location, 'race'> & { kind: Location['kind'] | 'Clearing' }) {
  const icon = document.createElement('i')
  icon.className = 'settlement-icon'
  icon.setAttribute('aria-hidden', 'true')
  if (kind === 'Clearing') icon.classList.add('clearing')
  else icon.style.backgroundPosition = `${settlementColumns[kind] * 10}% ${race === 'humans' ? 0 : 100}%`
  return icon
}
