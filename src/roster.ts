import { troop, type Troop } from './content/creatures.ts'
import { archerY } from './rendering/archer.ts'

export const portraits = {
  [troop.infantry]: { id: 'infantry', name: 'Infantry', effect: 'Draw a front line of fast melee fighters.', frame: 0 },
  [troop.archer]: { id: 'archers', name: 'Archers', effect: 'Draw archers to fire from behind the front line.', frame: archerY + 5 * 32 },
}

export function portrait(sheet: HTMLCanvasElement, kind: Troop) {
  const icon = document.createElement('canvas')
  icon.width = icon.height = 24
  icon.setAttribute('aria-hidden', 'true')
  icon.getContext('2d')!.drawImage(sheet, 37, portraits[kind].frame + 1, 24, 24, 0, 0, 24, 24)
  return icon
}
