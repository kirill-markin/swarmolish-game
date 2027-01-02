import type { Page } from './bestiary-pages.ts'
import type { Race } from './content/races.ts'
import { unitPortrait } from './faction-icons.ts'
import type { Location } from './generation/campaign-base.ts'
import type { Card } from './handbook-card.ts'
import { factIcon, type FactIcon } from './handbook-icons.ts'
import { marker } from './rendering/atlas-settlements.ts'
import './bestiary-icon.css'

export type Entry = Card & { page: Page, faction?: Race, kind?: Location['kind'], symbol?: FactIcon }

export function bestiaryIcon(entry: Pick<Entry, 'name' | 'icon' | 'figure' | 'illustration' | 'kind' | 'symbol'>): HTMLElement {
  const icon = document.createElement('span')
  icon.className = 'bestiary-icon'
  icon.ariaHidden = 'true'
  const { symbol, kind, figure, illustration } = entry
  if (symbol) icon.innerHTML = factIcon(symbol)
  else if (entry.icon) icon.innerHTML = entry.icon
  else if (kind) icon.append(marker({ kind, race: 'humans' }))
  else if (figure) icon.innerHTML = unitPortrait(figure.race, figure.id)
  else if (illustration) {
    void import('./handbook-art.ts').then(({ illustrateIcon }) => illustrateIcon(icon, illustration))
      .catch(reason => console.warn('Cannot load the Bestiary icon.', { entry: entry.name, reason }))
  } else throw new RangeError(`Missing Bestiary icon for ${entry.name}`)
  return icon
}
