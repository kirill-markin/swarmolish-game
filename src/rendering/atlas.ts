import type { Kingdom } from '../generation/campaign.ts'
import { atlasOverlaps, type AtlasBounds, type AtlasView } from '../input/atlas.ts'
import { LoadError } from '../lazy.ts'

import { atlasTileLevel, atlasTileSize, districtStep, tileBounds, tileKey, tileRange, tilesFor, worldTileApron, type Tile } from './atlas-tiles.ts'
import type { Settlement } from './settlement-art.ts'
import { loadSheet } from './sheets.ts'

const cacheMargin = 48

type Sketch = { bitmap: ImageBitmap, step: number }
type TileResult = { bitmap: ImageBitmap, settlements: Settlement[] }
export type DistrictArt = { layout: Settlement, sheet: ImageBitmap }

export function landscape(layer: Element, seed: number, onDistrict: (art: DistrictArt) => void) {
  const workers = new Map<Worker, Tile | undefined>()
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let paused = false
  const cache = new Map<string, { tile: Tile, canvas: HTMLCanvasElement, ids: number[] }>()
  const districts = new Map<number, DistrictArt>()
  let wanted: Tile[] = []
  let key = ''
  let visible: AtlasBounds
  let primarySize = atlasTileSize
  let connectPainter: Kingdom['connectPainter'] | undefined
  let latest: { promise: Promise<void>, resolve: () => void, reject: (reason: Error) => void } | undefined

  const capacity = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))

  function paintNext() {
    if (paused || !latest || !connectPainter) return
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
    if (!pending) latest.resolve()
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
        layer.prepend(canvas)
        return
      }
      void receive(started, data).catch(error => {
        data.bitmap.close()
        if (workers.has(started)) fail(error)
      })
    }
    connectPainter?.(started)
    return started
  }

  function present(tile: Tile, canvas: HTMLCanvasElement) {
    if (primarySize > atlasTileSize * districtStep && tile.size <= atlasTileSize * districtStep) {
      canvas.remove()
      return
    }
    if (!atlasOverlaps(tileBounds(tile), visible)) {
      canvas.remove()
      return
    }
    // Keep already painted scales underneath the requested one until its tiles arrive.
    const level = Math.log2(tile.size / atlasTileSize)
    canvas.style.zIndex = String(tile.size === primarySize ? 32 : 30 - level)
    if (!canvas.isConnected) layer.append(canvas)
  }

  function trim() {
    if (cache.size <= wanted.length + cacheMargin) return
    const keep = new Set(wanted.map(tileKey))
    for (const [id, { canvas }] of cache) {
      if (keep.has(id)) continue
      canvas.remove()
      cache.delete(id)
      if (cache.size <= wanted.length + cacheMargin) break
    }
    const retained = new Set([...cache.values()].flatMap(entry => entry.ids))
    for (const id of districts.keys()) if (!retained.has(id)) districts.delete(id)
  }

  async function receive(worker: Worker, { bitmap: data, settlements }: TileResult) {
    // Hold the tile until its buildings can be shown in the same frame.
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
    const apron = worldTileApron * tile.size / (data.width - 2 * worldTileApron)
    canvas.style.left = tile.left - apron + 'px'
    canvas.style.top = tile.top - apron + 'px'
    canvas.style.width = canvas.style.height = tile.size + 2 * apron + 'px'
    if (tile.size > atlasTileSize) canvas.classList.add('atlas-regional')
    canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(data)
    cache.set(tileKey(tile), { tile, canvas, ids: settlements.map(s => s.id) })
    for (const item of art) {
      if (districts.has(item.layout.id)) continue
      districts.set(item.layout.id, item)
      onDistrict(item)
    }
    present(tile, canvas)
    // Cached tiles must be opaque from the first frame when scouting opens.
    if (canvas.isConnected && !reducedMotion.matches && !layer.closest('[hidden]')) {
      canvas.animate([{ opacity: 0 }, { opacity: 1 }], 140)
    }
    trim()
    paintNext()
  }

  // Resolves when the requested view is painted or replaced by another view.
  function request(view: AtlasView, width: number, height: number): Promise<void> {
    const level = atlasTileLevel(view.zoom)
    const primary = tileRange(view, width, height, level)
    const backup = tileRange(view, width, height, level + 2)
    const next = Object.values(primary).concat(Object.values(backup)).join(',')
    if (next === key && latest) return latest.promise

    key = next
    primarySize = primary.size
    const w = width / (2 * view.zoom), h = height / (2 * view.zoom)
    const screen = { left: view.x - w, right: view.x + w, top: view.y - h, bottom: view.y + h }
    visible = {
      left: primary.left * primary.size, top: primary.top * primary.size,
      right: (primary.right + 1) * primary.size, bottom: (primary.bottom + 1) * primary.size,
    }
    const detail = tilesFor(primary, view)
    const coarse = tilesFor(backup, view)
    const onScreen = (tile: Tile) => atlasOverlaps(tileBounds(tile), screen)
    wanted = [...coarse.filter(onScreen), ...detail.filter(onScreen), ...detail.filter(tile => !onScreen(tile)),
      ...coarse.filter(tile => !onScreen(tile))]
    for (const { tile, canvas } of cache.values()) present(tile, canvas)
    trim()
    latest?.resolve()
    let resolve!: () => void
    let reject!: (reason: Error) => void
    const promise = new Promise<void>((done, fail) => { resolve = done; reject = fail })
    latest = { promise, resolve, reject }
    paintNext()
    return promise
  }

  const first = startWorker()
  workers.set(first, undefined)
  first.postMessage(seed)
  return {
    connect(connect: Kingdom['connectPainter']) {
      connectPainter = connect
      for (const worker of workers.keys()) connect(worker)
      paintNext()
    },
    request,
    districts,
    pause() { paused = true },
    resume() {
      paused = false
      paintNext()
    },
  }
}
