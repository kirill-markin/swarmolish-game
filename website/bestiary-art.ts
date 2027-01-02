import type { Entry } from '../src/bestiary-icon.ts'
import { unitCatalogs, unitFor, type UnitDefinition } from '../src/content/units.ts'
import { unitPortrait } from '../src/faction-icons.ts'
import demons from '../src/generated/demons-figures.webp.ts'
import humans from '../src/generated/humans-figures.webp.ts'
import { factIcon, type FactIcon } from '../src/handbook-icons.ts'
import journal from '../src/input/journal.svg?raw'
import points from '../src/input/upgrades.svg?raw'
import { settlementColumns, settlementSheet } from '../src/rendering/atlas-settlements.ts'
import { figureColumn } from '../src/rendering/portrait-size.ts'
import { escapeHtml } from './html.ts'

export function figure({ race, art }: UnitDefinition): string {
  return `<svg aria-hidden="true" viewBox="${figureColumn[art]} 0 1 1" overflow="hidden">
    <image href="${{ humans, demons }[race]}" width="${unitCatalogs[race].order.length}" height="1"/>
  </svg>`
}

// The game mounts shared SVG definitions and resolves UI files relative to its client module.
export function symbol(icon: FactIcon): string {
  if (icon === 'star') return '★'
  if (icon === 'training') return journal
  if (icon === 'cost') return points
  return factIcon(icon)
}

export async function picture(entry: Entry, size: 'small' | 'large'): Promise<string> {
  const { kind, illustration, icon, figure: unit } = entry
  if (unit) return size === 'small' ? unitPortrait(unit.race, unit.id) : figure(unitFor(unit.race, unit.id))
  if (kind) {
    const marker = (row: number) => `<span class="book-marker" style="background-image:${escapeHtml(settlementSheet)};
      background-position:${settlementColumns[kind] * 10}% ${row}%"></span>`
    return size === 'small' ? marker(0) : marker(0) + marker(100)
  }
  if (icon) return icon
  if (illustration) {
    const { iconSize, illustrationStyles } = await import('../src/handbook-art.ts')
    const layers = await illustrationStyles(illustration, size === 'small' ? iconSize : 112)
    return layers.map(style => `<span class="book-sprite" style="${escapeHtml(style)}"></span>`).join('')
  }
  if (entry.symbol) return symbol(entry.symbol)
  throw new RangeError(`Missing Bestiary art for ${entry.page}`)
}
