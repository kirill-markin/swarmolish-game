import type { Spell } from './content/spell-ids.ts'

export function freehandSpell(spell: Spell) {
  return spell === 'iceWall' || spell === 'tornado'
}

export function freehandCount(spell: 'iceWall' | 'tornado') {
  return 'freehand:' + spell
}

export function isFreehandCount(key: string) {
  return key === freehandCount('iceWall') || key === freehandCount('tornado')
}
