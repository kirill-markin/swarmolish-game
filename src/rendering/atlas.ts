import type { CampaignLayout } from '../generation/campaign-base.ts'
import { atlasOverlaps, type AtlasBounds, type AtlasView } from '../input/atlas.ts'
import { LoadError } from '../lazy.ts'

import { atlasTileLevel, atlasTileSize, tileBounds, tileKey, tileRange, tilesFor, type Tile } from './atlas-tiles.ts'

const cacheMargin = 48

export function landscape(layer: Element, seed: number, layout: CampaignLayout) {
  let worker: Worker | undefined
  let paused = false
  const cache = new Map<string, { tile: Tile, canvas: HTMLCanvasElement }>()
  let wanted: Tile[] = []
  let active: Tile | undefined
  let key = ''
  let visible: AtlasBounds
  let primarySize = atlasTileSize
  let latest: { promise: Promise<void>, resolve: () => void, reject: (reason: Error) => void } | undefined

  function paintNext() {
    if (active || paused || !latest) return
    for (const tile of wanted) {
      if (cache.has(tileKey(tile))) continue
      active = tile
      worker ??= startWorker()
      worker.postMessage(tile)
      return
    }
    latest.resolve()
  }

  function startWorker(): Worker {
    const started = new Worker(new URL('./atlas.worker.ts', import.meta.url), { type: 'module' })
    started.onerror = event => {
      event.preventDefault()
      started.terminate()
      worker = active = undefined
      latest?.reject(new LoadError('Cannot paint the world map: '
        + (event.message || 'the painter failed to load. Check your connection and reload the page.')))
      key = ''
      latest = undefined
    }
    started.onmessage = receive
    started.postMessage({ seed, layout })
    return started
  }

  function present(tile: Tile, canvas: HTMLCanvasElement) {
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
  }

  function receive({ data }: MessageEvent<ImageBitmap>) {
    const tile = active!
    active = undefined
    const canvas = document.createElement('canvas')
    canvas.width = data.width
    canvas.height = data.height
    canvas.style.left = tile.left + 'px'
    canvas.style.top = tile.top + 'px'
    canvas.style.width = canvas.style.height = tile.size + 'px'
    if (tile.size > atlasTileSize) canvas.className = 'atlas-regional'
    canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(data)
    cache.set(tileKey(tile), { tile, canvas })
    present(tile, canvas)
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

  return {
    request,
    pause() { paused = true },
    resume() {
      paused = false
      paintNext()
    },
  }
}
