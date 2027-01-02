import { materialRecipes } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import type { AtlasBounds } from '../input/atlas.ts'
import type { SceneFrame } from './frame.ts'
import { structurePage } from './close-art.ts'
import { aimedSpell } from './spell-focus.ts'
import { spellPages } from './spell-pages.ts'
import { greatSpellScale, sigilSize, sigilX } from './magic-tiles.ts'
import { abilityY, landscapeY, materialTile } from './sheet.ts'
import { closeScale, factionRows, unitPageWidth } from './unit-sheet.ts'

const layouts = import.meta.glob<Record<string, number[]>>('../generated/*-architecture.json', { import: 'default' })
const urls = import.meta.glob<string>('../generated/*-architecture.webp.ts', { eager: true, import: 'default' })
const rows = new Map(Object.keys(urls).map((key, index) => [key, factionRows * 2 + index]))
export const detailRows = factionRows * 2 + rows.size

export type Structure = { row: number, url: string, frames: number[], scale: number, magic: boolean }
export type Tile = { page: Structure, index: number, left: number, top: number, right: number, bottom: number }
type Sheet = Race | 'shared'
type Index = { warm: Structure[], tiles: Map<number, Tile>, fine: Map<number, Tile>, ready: Promise<void> }
const loaded = new Map<Sheet, Index>()
const materialIcons = new Set(materialRecipes.map(recipe => {
  const { u, v } = materialTile(recipe)
  return v * unitPageWidth + u
}))
// Passive bursts have no aiming interval and can finish during a cold upload.
const bursts = new Set<keyof typeof spellPages>(['spell-rupture', 'spell-phoenix', 'spell-breath'])
async function index(race: Sheet, tiles: Map<number, Tile>, fine: Map<number, Tile>, warm: Structure[]) {
  const sources = await layouts['../generated/' + race + '-architecture.json']()
  for (const [name, values] of Object.entries(sources)) {
    const key = '../generated/' + race + '-' + name + '-architecture.webp.ts'
    const row = rows.get(key)
    if (row === undefined || !values.length || values.length % 8) throw new RangeError('Invalid architecture page ' + key)
    const detail = race === 'shared' && name.startsWith('spell-')
    const lookup = detail ? fine : tiles
    const scale = detail ? spellPages[name as keyof typeof spellPages].scale : name === 'great-spells' ? greatSpellScale : closeScale
    const magic = detail || race === 'shared' && (name === 'magic' || name === 'great-spells')
    const page: Structure = { row, url: urls[key], frames: [], scale, magic }
    if (race === 'shared' && (detail ? bursts.has(name as keyof typeof spellPages) : name !== 'ground')) warm.push(page)
    for (let i = 0; i < values.length; i += 8) {
      const [x, y, u, v, left, top, right, bottom] = values.slice(i, i + 8)
      const address = y * unitPageWidth + x
      if (lookup.has(address)) throw new RangeError('Duplicate architecture frame ' + key + ' at ' + x + ',' + y)
      lookup.set(address, { page, index: i / 8, left: left / scale, top: top / scale,
        right: right / scale, bottom: bottom / scale })
      page.frames.push(u, v, left, top, right, bottom)
    }
  }
}

export function architectureIndex(race: Sheet) {
  let entry = loaded.get(race)
  if (!entry) {
    const tiles = new Map<number, Tile>()
    const warm: Structure[] = []
    const fine = new Map<number, Tile>()
    const ready = index(race, tiles, fine, warm)
    entry = { tiles, fine, ready, warm }
    loaded.set(race, entry)
    void ready.catch(error => {
      tiles.clear()
      fine.clear()
      warm.length = 0
      console.warn('Cannot index close architecture', { race, error })
      window.setTimeout(() => loaded.delete(race), 10000)
    })
  }
  return entry
}

// The same atlas coordinates refer to different buildings in neighboring districts.
// Tag only the upload copy, leaving picking and the next frame on the original sheet.
export function inspectStructures(frame: SceneFrame, { left, top, right, bottom }: AtlasBounds, time: number,
  visible: (page: Structure, time: number) => boolean, label: (tile: Tile, i: number) => void, overlaysOnly: boolean, density: number) {
  const { upload, layers, offsets, actors, runs, end } = frame
  const effects = architectureIndex('shared')
  let indexing = false
  function inspect(race: Race, start: number, stop: number) {
    let lookup = loaded.get(race)?.tiles
    for (let i = start; i < stop; i += 8) {
      const u = upload[i + 2], v = upload[i + 3]
      if (u >= unitPageWidth || v >= landscapeY) continue
      const x = upload[i], y = upload[i + 1]
      if (x >= right || x + upload[i + 4] <= left || y >= bottom || y + upload[i + 5] <= top) continue
      lookup ??= architectureIndex(race).tiles
      if (!lookup.size) indexing = true
      const address = v * unitPageWidth + u
      const tile = lookup.get(address) ?? effects.tiles.get(address)
      if (!tile || x + tile.left >= right || x + tile.right <= left || y + tile.top >= bottom || y + tile.bottom <= top) continue
      visible(tile.page, time)
      // Each coordinate's low 12 bits retain the 1× UV for streaming and fading.
      upload[i + 2] += (structurePage + tile.page.row) * unitPageWidth
      upload[i + 3] += tile.index * unitPageWidth
    }
  }
  if (!overlaysOnly) {
    for (let j = 0; j < layers.length; j++) {
      const { race, shadowStart, terrainStart, sceneryStart, end } = layers[j]
      inspect(race, offsets[j] + shadowStart, offsets[j] + terrainStart)
      inspect(race, offsets[j] + sceneryStart, offsets[j] + end)
    }
    // Damage particles and chimney smoke are depth-sorted with the crowd.
    let start = actors, owner = 0
    for (let i = 0; i < runs.length; i += 2) {
      inspect(layers[owner].race, start, runs[i])
      start = runs[i]
      owner = runs[i + 1]
    }
    if (start < end) inspect(layers[owner].race, start, end)
  }
  // Scaled labels store their original tile dimensions and negate the source row.
  for (let i = end; i < frame.total; i += 8) {
    const x = upload[i], y = upload[i + 1]
    const x2 = x + upload[i + 4], y2 = y + upload[i + 5]
    if (Math.min(x, x2) >= right || Math.max(x, x2) <= left ||
        Math.min(y, y2) >= bottom || Math.max(y, y2) <= top) continue
    const address = -upload[i + 3] * unitPageWidth + upload[i + 2]
    let tile = effects.tiles.get(address)
    if (!tile) continue
    if (!tile.page.magic) {
      const material = materialIcons.has(address)
      if (overlaysOnly && !material) continue
      if (material || upload[i + 6] <= 32 && upload[i + 4] * density < 8) {
        label(tile, i)
        continue
      }
    }
    // Keep sampling the resident strip until the larger crop is on the GPU.
    if (tile.page.magic && Math.max(Math.abs(x2 - x), Math.abs(y2 - y)) * density > sigilSize * tile.page.scale) {
      const larger = effects.fine.get(address)
      if (larger && visible(larger.page, time)) tile = larger
      else visible(tile.page, time)
    } else visible(tile.page, time)
    upload[i + 2] += (structurePage + tile.page.row) * unitPageWidth
    upload[i + 3] -= tile.index * unitPageWidth
  }
  const warm = overlaysOnly ? [] : effects.warm
  const selected = aimedSpell && !overlaysOnly && effects.fine.get(abilityY * unitPageWidth + sigilX[aimedSpell])
  return { warm: selected ? [selected.page, ...warm] : warm, indexing }
}
