import { spellStats } from './content/spells.ts'
import type { Scar } from './generation/scars.ts'
import type { Point } from './world.ts'

export function meteorShower(center: Point, radius: number): Scar[] {
  const { count } = spellStats('armageddon')
  // Skip along a golden-angle spiral so consecutive hits land on different fronts.
  return Array.from({ length: count }, (_, i) => {
    const index = i * 7 % count
    const angle = index * Math.PI * (3 - Math.sqrt(5))
    const distance = radius * .77 * Math.sqrt(index / (count - 1))
    return {
      spell: 'armageddon', front: true, destroyed: [], radius: radius * (i % 4 ? .205 : .23),
      x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance,
    }
  })
}

// The survey assigns a town to the first footprint that touches it.
export function landingOrder(showers: readonly Scar[][]) {
  return showers[0].flatMap((_, i) => showers.map(shower => shower[i]))
}
