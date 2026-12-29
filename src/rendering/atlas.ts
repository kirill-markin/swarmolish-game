import type { Kingdom } from '../generation/campaign.ts'
import { atlasOverlaps, type AtlasBounds, type AtlasView } from '../input/atlas.ts'
import { LoadError } from '../lazy.ts'

import {
  atlasTileLevel, atlasTileSize, coversScreen, overviewStep, tileBounds, tileKey, tileRange, tilesFor, tileStep, worldTileApron, type Tile,
} from './atlas-tiles.ts'
import type { View } from '../world.ts'
import { approachDepth, terrainDepth } from './atlas-depth.ts'
import type { Settlement } from './settlement-art.ts'
import { loadSheet } from './sheets.ts'

const cacheMargin = 48

type Sketch = { bitmap: ImageBitmap, step: number }
type CachedTile = { tile: Tile, canvas: HTMLCanvasElement, art: DistrictArt[], depth?: Int16Array }
type TileResult = { bitmap: ImageBitmap, settlements: Settlement[], depth?: Int16Array }
export type DistrictArt = { layout: Settlement, sheet: ImageBitmap }

export function landscape(layer: Element, seed: number, onDistrict: (art: DistrictArt) => void) {
  const workers = new Map<Worker, Tile | undefined>()
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let paused = false
  const cache = new Map<string, CachedTile>()
  const districts = new Map<number, DistrictArt>()
  const scales = new Map<number, HTMLDivElement>()
  for (let size = atlasTileSize / 4; tileStep(size) < overviewStep; size *= 2) {
    const scale = document.createElement('div')
    scale.style.zIndex = String(30 - Math.log2(size / atlasTileSize))
    scales.set(size, scale)
    layer.append(scale)
  }
  let overviewReady = false
  let wanted: Tile[] = []
  let key = ''
  let screen: AtlasBounds
  let visible: AtlasBounds
  let primarySize = atlasTileSize
  let connectPainter: Kingdom['connectPainter'] | undefined
  let latest: { promise: Promise<void>, resolve: () => void, reject: (reason: Error) => void } | undefined

  const capacity = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))

  function paintNext() {
    if (paused || !latest || !connectPainter) return
    if (!workers.size && !overviewReady) workers.set(startWorker(), undefined)
    const busy = new Set([...workers.values()].flatMap(tile => tile ? [tileKey(tile)] : []))
    let pending = false
    for (const tile of wanted) {
      const id = tileKey(tile)
      if (cache.has(id)) continue
      pending = true
      if (busy.has(id)) continue
      const idle = [...workers].find(([, current]) => !current)
      if (!idle && workers.size >= capacity) return
      const worker = idle?.[0] ?? startWorker()
      workers.set(worker, tile)
      worker.postMessage(tile)
      busy.add(id)
    }
    if (!pending && (overviewReady || wanted.length)) latest.resolve()
  }

  function fail(error: Error) {
    for (const worker of workers.keys()) worker.terminate()
    workers.clear()
    if (latest) latest.reject(error)
    else console.warn('Cannot prepare the atlas sketch.', { error })
    key = ''
    latest = undefined
  }

  function startWorker() {
    const started = new Worker(new URL('./atlas.worker.ts', import.meta.url), { type: 'module' })
    started.onerror = event => {
      event.preventDefault()
      fail(new LoadError('Cannot paint the world map: '
        + (event.message || 'the painter failed to load. Check your connection and reload the page.')))
    }
    started.onmessage = ({ data }: MessageEvent<TileResult | Sketch>) => {
      if ('step' in data) {
        const { bitmap, step } = data
        const canvas = document.createElement('canvas')
        canvas.className = step === 16 ? 'atlas-sketch capital' : 'atlas-sketch'
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        canvas.style.transform = 'translate(-50%, -50%) scale(' + step + ')'
        canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(bitmap)
        if (step === overviewStep) {
          canvas.classList.add('overview')
          layer.append(canvas)
          fadeIn(canvas)
          overviewReady = true
          paintNext()
        } else layer.prepend(canvas)
        return
      }
      void receive(started, data).catch(error => {
        data.bitmap.close()
        if (workers.has(started)) fail(error)
      })
    }
    if (!workers.size && !overviewReady) started.postMessage(seed)
    connectPainter?.(started)
    return started
  }

  function fadeIn(canvas: HTMLCanvasElement) {
    if (!layer.closest('[hidden]') && !reducedMotion.matches) canvas.animate([{ opacity: 0 }, { opacity: 1 }], 220)
  }

  let depthSize = primarySize
  let depth = terrainDepth(cache, depthSize)
  const changed = new Set<number>()
  function refreshDepth(added: Tile | undefined) {
    const size = [...scales].find(([, scale]) => scale.classList.contains('ready'))?.[0] ?? primarySize
    if (depthSize !== size) {
      depthSize = size
      for (const id of districts.keys()) changed.add(id)
    } else if (!changed.size && added?.size !== size) return
    depth = terrainDepth(cache, size)
    for (const id of changed) {
      const district = districts.get(id)
      if (district) onDistrict(district)
    }
    changed.clear()
  }

  function showDistricts(art: DistrictArt[]) {
    for (const item of art) {
      districts.set(item.layout.id, item)
      changed.add(item.layout.id)
    }
  }

  function present({ tile, canvas, art }: CachedTile) {
    if (!atlasOverlaps(tileBounds(tile), visible)) {
      canvas.remove()
      return
    }
    if (canvas.isConnected || tile.size < primarySize) return
    const scale = scales.get(tile.size)!
    scale.append(canvas)
    if (scale.classList.contains('ready')) {
      fadeIn(canvas)
      showDistricts(art)
    }
  }

  // Fade a whole resolution together. Overlapping translucent tiles would outline the grid.
  function showScale(size: number) {
    const scale = scales.get(size)!
    if (size < primarySize || !coversScreen(screen, size, cache)) return
    if (size === primarySize) {
      for (const [other, layer] of scales) if (other < size) layer.classList.remove('ready')
      layer.classList.toggle('fine', size < atlasTileSize)
    }
    if (scale.classList.contains('ready')) return
    scale.classList.add('ready')
    for (const { tile, canvas, art } of cache.values()) {
      if (tile.size === size && canvas.isConnected) showDistricts(art)
    }
  }

  function trim() {
    if (cache.size <= wanted.length + cacheMargin) return
    const keep = new Set(wanted.map(tileKey))
    // A zoom-out can shrink the cache budget before the new scale finishes painting.
    const unused = [...cache].filter(([id, { tile, canvas }]) => !keep.has(id) &&
      !(tile.size < primarySize && canvas.isConnected && scales.get(tile.size)!.classList.contains('ready')))
    unused.sort(([, a], [, b]) => Number(a.canvas.isConnected) - Number(b.canvas.isConnected))
    for (const [id, { canvas }] of unused) {
      if (canvas.isConnected && !reducedMotion.matches && !layer.closest('[hidden]')) {
        canvas.animate([{ opacity: 0 }], 220).onfinish = () => canvas.remove()
      } else canvas.remove()
      cache.delete(id)
      if (cache.size <= wanted.length + cacheMargin) break
    }
    const retained = new Set([...cache.values()].flatMap(entry => entry.art.map(item => item.layout.id)))
    for (const id of districts.keys()) if (!retained.has(id)) districts.delete(id)
  }

  async function receive(worker: Worker, { bitmap: data, settlements, depth }: TileResult) {
    const art = await Promise.all(settlements.map(async layout => ({ layout, sheet: await loadSheet(layout.race) })))
    const tile = workers.get(worker)
    if (!tile) {
      data.close()
      return
    }
    workers.set(worker, undefined)
    const canvas = document.createElement('canvas')
    canvas.width = data.width
    canvas.height = data.height
    const step = tileStep(tile.size)
    const apron = worldTileApron * step
    canvas.style.left = tile.left - apron + 'px'
    canvas.style.top = tile.top - apron + 'px'
    canvas.style.transform = 'scale(' + step + ')'
    if (tile.size > atlasTileSize) canvas.classList.add('atlas-regional')
    canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(data)
    const entry = { tile, canvas, art, depth }
    cache.set(tileKey(tile), entry)
    present(entry)
    showScale(tile.size)
    refreshDepth(depth ? tile : undefined)
    trim()
    paintNext()
  }

  // Resolves when the requested view is painted or replaced by another view.
  function request(view: AtlasView, width: number, height: number): Promise<void> {
    const level = atlasTileLevel(view.zoom)
    const primary = tileRange(view, width, height, level)
    const backup = tileRange(view, width, height, level < 0 ? 0 : level + 2)
    const next = Object.values(primary).concat(Object.values(backup)).join(',')
    if (next === key && latest) return latest.promise

    key = next
    primarySize = primary.size
    const w = width / (2 * view.zoom), h = height / (2 * view.zoom)
    screen = { left: view.x - w, right: view.x + w, top: view.y - h, bottom: view.y + h }
    visible = {
      left: primary.left * primary.size, top: primary.top * primary.size,
      right: (primary.right + 1) * primary.size, bottom: (primary.bottom + 1) * primary.size,
    }
    if (level >= 0 || ![atlasTileSize / 4, atlasTileSize / 2].some(size =>
      scales.get(size)!.classList.contains('ready') && coversScreen(screen, size, cache))) layer.classList.remove('fine')
    const detail = tileStep(primary.size) < overviewStep ? tilesFor(primary, view) : []
    const coarse = tileStep(backup.size) < overviewStep ? tilesFor(backup, view) : []
    const onScreen = (tile: Tile) => atlasOverlaps(tileBounds(tile), screen)
    wanted = [...coarse.filter(onScreen), ...detail.filter(onScreen), ...detail.filter(tile => !onScreen(tile)),
      ...coarse.filter(tile => !onScreen(tile))]
    for (const entry of cache.values()) present(entry)
    for (const [size, scale] of scales) {
      if (!detail.length) scale.classList.remove('ready')
      else if (size === primarySize || !scale.classList.contains('ready')) showScale(size)
    }
    refreshDepth(undefined)
    trim()
    latest?.resolve()
    let resolve!: () => void
    let reject!: (reason: Error) => void
    const promise = new Promise<void>((done, fail) => { resolve = done; reject = fail })
    latest = { promise, resolve, reject }
    paintNext()
    return promise
  }

  workers.set(startWorker(), undefined)
  return {
    connect(connect: Kingdom['connectPainter']) {
      connectPainter = connect
      for (const worker of workers.keys()) connect(worker)
      paintNext()
    },
    request,
    districts,
    get depth() { return depth },
    approachDepth(x: number, y: number, frame: View, district: Pick<View, 'cx' | 'cy'>) {
      return approachDepth(cache, depthSize, x, y, frame, district)
    },
    pause() { paused = true },
    resume() {
      paused = false
      paintNext()
    },
  }
}
