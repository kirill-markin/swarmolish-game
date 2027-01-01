import { biomeId, type Biome } from '../content/biomes.ts'
import { naturalAsh } from '../generation/biome-surface.ts'
import { impactAt, type Footprint } from '../generation/impact-terrain.ts'
import type { Scar } from '../generation/scars.ts'
import { segmentIndex, type Segment } from '../generation/world-grid.ts'

export type NativeWorld = Readonly<{ seed: number, footprints: readonly Footprint[] }>

// Use a fixed world grid even when the renderer changes zoom or a troop changes districts.
export function nativeTerrain({ seed, footprints }: NativeWorld) {
  const ashAt = naturalAsh(seed)
  const cells = new Map<number, Biome>()
  const impacts = segmentIndex<Footprint & Segment>([], 0, 1024)
  for (const area of footprints) impacts.add({ ...area, a: area, b: area })

  function add(scars: readonly Scar[]) {
    for (const area of scars) impacts.add({ ...area, islands: [], a: area, b: area })
    cells.clear()
  }

  function biomeAt(x: number, y: number): Biome {
    const col = Math.floor(x / 4), row = Math.floor(y / 4)
    const key = row * 131072 + col
    const cached = cells.get(key)
    if (cached !== undefined) return cached
    const u = col * 4 + 2, v = row * 4 + 2
    const impact = impactAt(impacts(u, v), u, v, 0)
    const ash = (impact && impact.spell !== 'moonfall') || ashAt(u, v)
    const biome = ash ? biomeId.inferno : biomeId.grassland
    if (cells.size >= 16384) cells.clear()
    cells.set(key, biome)
    return biome
  }

  return { biomeAt, add }
}
