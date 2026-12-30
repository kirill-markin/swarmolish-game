import type { Race } from '../content/races.ts'
import type { AtlasBounds } from '../input/atlas.ts'
import type { SceneFrame } from './frame.ts'
import { structurePage } from './close-art.ts'
import { landscapeY } from './sheet.ts'
import { closeScale, fieldArt, unitPageWidth } from './unit-sheet.ts'

const layouts = import.meta.glob<Record<string, number[]>>('../generated/*-architecture.json', { import: 'default' })
const urls = import.meta.glob<string>('../generated/*-architecture.webp', { eager: true, import: 'default', query: '?no-inline' })
const rows = new Map(Object.keys(urls).map((key, index) => [key, fieldArt.length * 2 + index]))
export const detailRows = fieldArt.length * 2 + rows.size

export type Structure = { row: number, url: string, frames: number[] }
type Tile = { page: Structure, index: number, left: number, top: number, right: number, bottom: number }
type Sheet = Race | 'shared'
type Index = { lookup: Map<number, Tile>, warm: Structure[] }
const loaded = new Map<Sheet, Index>()

async function index(race: Sheet) {
  const sources = await layouts['../generated/' + race + '-architecture.json']()
  const lookup = new Map<number, Tile>()
  const warm: Structure[] = []
  for (const [name, values] of Object.entries(sources)) {
    const key = '../generated/' + race + '-' + name + '-architecture.webp'
    const row = rows.get(key)
    if (row === undefined || !values.length || values.length % 8) throw new RangeError('Invalid architecture page ' + key)
    const page: Structure = { row, url: urls[key], frames: [] }
    if (race === 'shared' && name !== 'ground') warm.push(page)
    for (let i = 0; i < values.length; i += 8) {
      const [x, y, u, v, left, top, right, bottom] = values.slice(i, i + 8)
      const address = y * unitPageWidth + x
      if (lookup.has(address)) throw new RangeError('Duplicate architecture frame ' + key + ' at ' + x + ',' + y)
      lookup.set(address, { page, index: i / 8, left: left / closeScale, top: top / closeScale,
        right: right / closeScale, bottom: bottom / closeScale })
      page.frames.push(u, v, left, top, right, bottom)
    }
  }
  return { lookup, warm }
}

function lookupFor(race: Sheet) {
  const pending: Index = { lookup: new Map(), warm: [] }
  loaded.set(race, pending)
  void index(race).then(lookup => loaded.set(race, lookup)).catch(error => {
    console.warn('Cannot index close architecture', { race, error })
    window.setTimeout(() => loaded.delete(race), 10000)
  })
  return pending
}

// The same atlas coordinates refer to different buildings in neighboring districts.
// Tag only the upload copy, leaving picking and the next frame on the original sheet.
export function inspectStructures({ upload, layers, offsets, actors, end }: SceneFrame, { left, top, right, bottom }: AtlasBounds, time: number,
  visible: (page: Structure, time: number) => void) {
  const effects = loaded.get('shared') ?? lookupFor('shared')
  function inspect(start: number, stop: number, buildings?: Map<number, Tile>) {
    for (let i = start; i < stop; i += 8) {
      const u = upload[i + 2], v = upload[i + 3]
      if (u >= unitPageWidth || v >= landscapeY) continue
      const x = upload[i], y = upload[i + 1]
      if (x >= right || x + upload[i + 4] <= left || y >= bottom || y + upload[i + 5] <= top) continue
      const address = v * unitPageWidth + u
      const tile = buildings?.get(address) ?? effects.lookup.get(address)
      if (!tile || x + tile.left >= right || x + tile.right <= left || y + tile.top >= bottom || y + tile.bottom <= top) continue
      visible(tile.page, time)
      // Each coordinate's low 12 bits retain the 1× UV for streaming and fading.
      upload[i + 2] += (structurePage + tile.page.row) * unitPageWidth
      upload[i + 3] += tile.index * unitPageWidth
    }
  }
  for (let j = 0; j < layers.length; j++) {
    const { race, shadowStart, terrainStart, sceneryStart, overlayStart, end } = layers[j]
    const base = offsets[j]
    inspect(base + shadowStart, base + terrainStart)
    if (sceneryStart < overlayStart) {
      inspect(base + sceneryStart, base + overlayStart, (loaded.get(race) ?? lookupFor(race)).lookup)
    }
    inspect(base + overlayStart, base + end)
  }
  inspect(actors, end)
  return effects.warm
}
