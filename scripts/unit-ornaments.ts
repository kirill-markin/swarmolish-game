import type { Race } from '../src/content/races.ts'
import type { UnitArt } from '../src/content/units.ts'
import type { Mark, Ornament } from '../src/rendering/macro-unit-layout.ts'

// Find space on the actual material for a cut, stitch or glint. Rounded suit
// panels can take rivets. An isolated bright blade or a claw gets a slim etch.
export function ornaments(race: Race, art: UnitArt, eye: Mark, image: Uint32Array, size: number) {
  const scale = size / 160
  const demon = race === 'demons'
  const paws = demon && (art === 'worker' || art === 'flier' || art === 'fast' || art === 'legendary')
  const candidates: Ornament[] = []
  function material(index: number, x: number, y: number) {
    const color = image[index]
    if (!color) return -1
    const r = color & 255, g = color >>> 8 & 255, b = color >>> 16 & 255
    if (paws && y > 87 && r > 199 && g > 138 && b > 78) return 0
    if (paws) return -1
    if (!demon && (art === 'worker' || art === 'archer' || art === 'medic' || art === 'archerVeteran')) {
      if (g > b && g > r || b > r * 1.27 && b > 98) return 1
      if (art === 'worker' && r > 214 && g > 143 && b < 97 && y < eye[1]) return 2
    }
    if (!demon && r > 124 && b > 111 && Math.abs(r - b) < 44 && Math.abs(g - b) < 33) return 3
    if (r > 213 && g > 126 && b < 68) return 4
    if (demon && r > 130 && b > 86 && g < r * .64 && Math.abs(x - 80) < 39) return 5
    return -1
  }
  const pitch = Math.round(1.35 * scale)
  for (let j = 3 * pitch; j < size - 3 * pitch; j += pitch) {
    for (let i = 3 * pitch; i < size - 3 * pitch; i += pitch) {
      const x = i / scale, y = j / scale
      if ((x - eye[0]) ** 2 + (y - eye[1]) ** 2 < 15 ** 2) continue
      const p = j * size + i
      const kind = material(p, x, y)
      if (kind < 0) continue
      const radius = kind === 0 || kind === 4 ? pitch : pitch * 2
      if (material(p - radius, x, y) !== kind || material(p + radius, x, y) !== kind ||
          material(p - size * radius, x, y) !== kind || material(p + size * radius, x, y) !== kind) continue
      candidates.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10, kind])
    }
  }
  const parts: Ornament[] = []
  for (const mark of candidates.sort((a,b) => Math.abs(b[0] - 80) - Math.abs(a[0] - 80))) {
    const [x,y,kind] = mark
    const spacing = kind === 0 ? 6 : 17
    if (parts.some(([px,py]) => (x - px) ** 2 + (y - py) ** 2 < spacing ** 2)) continue
    parts.push(mark)
    if (parts.length === 9) break
  }
  return parts
}
