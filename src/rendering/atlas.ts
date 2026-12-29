import type { Kingdom } from '../generation/campaign.ts'
import { atlasOverlaps, type AtlasBounds, type AtlasView } from '../input/atlas.ts'
import { LoadError } from '../lazy.ts'

import {
  atlasTileLevel, atlasTileSize, coversScreen, finestTileSize, lastDepthSize, overviewStep,
  tileBounds, tileKey, tileRange, tilesFor, tileStep, worldTileApron, type Tile,
} from './atlas-tiles.ts'
import type { Point, View } from '../world.ts'
import { microCoverage, nearestDetail, scaleFades } from './atlas-visibility.ts'
import { approachDepth, terrainDepth } from './atlas-depth.ts'
import type { Settlement } from './settlement-art.ts'
import { loadSheet } from './sheets.ts'

const cacheMargin = 48

type Sketch = { bitmap: ImageBitmap, step: number }
type CachedTile = { tile: Tile, canvas: HTMLCanvasElement, art: DistrictArt[], depth?: Int16Array, points?: Float64Array }
type TileResult = { bitmap: ImageBitmap, settlements: Settlement[], depth?: Int16Array, points?: Float64Array }
export type DistrictArt = { layout: Settlement, sheet: ImageBitmap }

export function landscape(layer: Element, seed: number, onDistrict: (art: DistrictArt) => void) {
  const workers = new Map<Worker, Tile | undefined>()
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let paused = false
  const cache = new Map<string, CachedTile>()
  const waiting = new Map<string, { tile: Tile, result: TileResult }>()
  const sheets = new Map<Settlement['race'], ImageBitmap | undefined>()
  const artBySite = new Map<number, DistrictArt>()
  const fades = scaleFades(trim)
  const districts = new Map<number, DistrictArt>()
  const scales = new Map<number, HTMLDivElement>()
  for (let size = finestTileSize; tileStep(size) < overviewStep; size *= 2) {
    const scale = document.createElement('div')
    scale.style.zIndex = String(30 - Math.log2(size / atlasTileSize))
    scales.set(size, scale)
    layer.append(scale)
  }
  let overviewReady = false
  let wanted: Tile[] = []
  let wantedKeys = new Set<string>()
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
      if (waiting.has(id) || busy.has(id)) continue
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
    for (const { result } of waiting.values()) result.bitmap.close()
    waiting.clear()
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
      try {
        receive(started, data)
      } catch (error) {
        data.bitmap.close()
        if (error instanceof Error) fail(error)
        else throw error
      }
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
  let micro: ReturnType<typeof microCoverage> | undefined
  function updateCoverage() {
    micro = primarySize < lastDepthSize ? microCoverage(screen, primarySize, cache, depthSize) : undefined
  }

  const changed = new Set<number>()
  function refreshDepth(added: Tile | undefined) {
    const size = micro?.depth ??
      [...scales].find(([size, scale]) => size >= lastDepthSize && scale.classList.contains('ready') &&
        coversScreen(screen, size, cache))?.[0] ?? depthSize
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
    if (canvas.isConnected || tile.size < primarySize || tile.size < lastDepthSize) return
    const scale = scales.get(tile.size)!
    scale.append(canvas)
    if (scale.classList.contains('ready')) {
      fadeIn(canvas)
      showDistricts(art)
    }
  }

  function presentMicro(tile: Tile, canvas: HTMLCanvasElement) {
    if (canvas.isConnected) return
    const bounds = tileBounds(tile)
    if (atlasOverlaps(bounds, visible) && coversScreen(bounds, atlasTileSize, cache)) {
      scales.get(tile.size)!.append(canvas)
    }
  }

  function trackFade(size: number, scale: HTMLDivElement) {
    if (size < lastDepthSize) void fades.track(size, scale.getAnimations().map(animation => animation.finished))
  }

  function hideScale(size: number) {
    const scale = scales.get(size)!
    if (!scale.classList.contains('ready')) return
    scale.classList.remove('ready')
    trackFade(size, scale)
  }

  // Fade a whole resolution together. Overlapping translucent tiles would outline the grid.
  function showScale(size: number) {
    const scale = scales.get(size)!
    if (size < primarySize) return
    if (size < lastDepthSize) {
      if (size !== primarySize || !micro?.ready) return
    } else if (!coversScreen(screen, size, cache)) return
    if (size === primarySize) {
      for (const other of scales.keys()) if (other < size) hideScale(other)
      layer.classList.toggle('fine', size < atlasTileSize)
    }
    const shown = scale.classList.contains('ready')
    if (shown && size >= lastDepthSize) return
    if (!shown) scale.classList.add('ready')
    for (const { tile, canvas, art } of cache.values()) {
      if (tile.size !== size) continue
      if (size < lastDepthSize) presentMicro(tile, canvas)
      else if (canvas.isConnected) showDistricts(art)
    }
    if (!shown) trackFade(size, scale)
  }

  function trim() {
    const budget = wanted.length + cacheMargin
    const release = primarySize >= lastDepthSize && [...cache.values()].some(entry => entry.points)
    if (cache.size <= budget && !release) return
    // A zoom-out can shrink the cache budget before the new scale finishes painting.
    const unused = [...cache].filter(([id, { tile, canvas }]) => {
      if (wantedKeys.has(id)) return false
      if (!canvas.isConnected) return true
      if (fades.retains(tile.size)) return false
      const onScreen = atlasOverlaps(tileBounds(tile), screen)
      if (tile.size === depthSize && onScreen) return false
      const outgoing = tile.size < primarySize || tile.size < lastDepthSize && onScreen
      return !outgoing || !scales.get(tile.size)!.classList.contains('ready')
    })
    unused.sort(([, a], [, b]) => Number(a.canvas.isConnected) - Number(b.canvas.isConnected))
    for (const [id, { canvas, tile }] of unused) {
      if (cache.size <= budget && (!release || tile.size >= lastDepthSize)) continue
      if (tile.size >= lastDepthSize && canvas.isConnected && !reducedMotion.matches && !layer.closest('[hidden]')) {
        canvas.animate([{ opacity: 0 }], 220).onfinish = () => canvas.remove()
      } else canvas.remove()
      cache.delete(id)
    }
    const retained = new Set([...cache.values()].flatMap(entry => entry.art.map(item => item.layout.id)))
    for (const id of artBySite.keys()) {
      if (retained.has(id)) continue
      artBySite.delete(id)
      districts.delete(id)
    }
  }

  function requestSheet(race: Settlement['race']) {
    sheets.set(race, undefined)
    void loadSheet(race).then(sheet => {
      sheets.set(race, sheet)
      for (const { tile, result } of waiting.values()) publish(tile, result)
      paintNext()
    }, error => {
      sheets.delete(race)
      for (const { result } of waiting.values()) {
        if (result.settlements.some(layout => layout.race === race)) return fail(error)
      }
    }).catch(fail)
  }

  function receive(worker: Worker, result: TileResult) {
    const tile = workers.get(worker)
    if (!tile) return result.bitmap.close()
    workers.set(worker, undefined)
    const id = tileKey(tile)
    if (!wantedKeys.has(id)) result.bitmap.close()
    else {
      for (const { race } of result.settlements) if (!sheets.has(race)) requestSheet(race)
      waiting.set(id, { tile, result })
      publish(tile, result)
    }
    paintNext()
  }

  function publish(tile: Tile, { bitmap: data, settlements, depth, points }: TileResult) {
    if (settlements.some(layout => !sheets.get(layout.race))) return
    const id = tileKey(tile)
    const art = settlements.map(layout => {
      const current = artBySite.get(layout.id)
      if (current) return current
      const item = { layout, sheet: sheets.get(layout.race)! }
      artBySite.set(layout.id, item)
      return item
    })
    const canvas = document.createElement('canvas')
    canvas.width = data.width
    canvas.height = data.height
    const step = tileStep(tile.size)
    // Layout rounds lengths to fractions of a CSS pixel. Offset the apron in texture pixels.
    canvas.style.left = `calc(${tile.left}px - var(--west, 0px))`
    canvas.style.top = `calc(${tile.top}px - var(--north, 0px))`
    canvas.style.transform = 'scale(' + step + ') translate(' + -worldTileApron + 'px,' + -worldTileApron + 'px)'
    if (tile.size > atlasTileSize) canvas.classList.add('atlas-regional')
    canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(data)
    const entry = { tile, canvas, art, depth, points }
    waiting.delete(id)
    cache.set(id, entry)
    const wasReady = micro?.ready
    updateCoverage()
    if (tile.size >= lastDepthSize) {
      present(entry)
      showScale(tile.size)
    } else if (wasReady) presentMicro(tile, canvas)
    if (micro?.ready && (!wasReady || tile.size === atlasTileSize)) showScale(primarySize)
    refreshDepth(depth ? tile : undefined)
    trim()
  }

  // Resolves when the requested view is painted or replaced by another view.
  function request(view: AtlasView, width: number, height: number): Promise<void> {
    const level = atlasTileLevel(view.zoom)
    const primary = tileRange(view, width, height, level)
    const backup = tileRange(view, width, height, level < 0 ? 0 : level + 2)
    const next = Object.values(primary).concat(Object.values(backup)).join(',')
    const w = width / (2 * view.zoom), h = height / (2 * view.zoom)
    screen = { left: view.x - w, right: view.x + w, top: view.y - h, bottom: view.y + h }
    if (next === key && latest) return latest.promise

    key = next
    primarySize = primary.size
    updateCoverage()
    visible = {
      left: primary.left * primary.size, top: primary.top * primary.size,
      right: (primary.right + 1) * primary.size, bottom: (primary.bottom + 1) * primary.size,
    }
    const detail = tileStep(primary.size) < overviewStep ? tilesFor(primary, view) : []
    const coarse = tileStep(backup.size) < overviewStep ? tilesFor(backup, view) : []
    const onScreen = (tile: Tile) => atlasOverlaps(tileBounds(tile), screen)
    const center = detail.filter(onScreen)
    const first = primarySize < lastDepthSize ? 0 : 1
    wanted = [...center.slice(0, first), ...coarse.filter(onScreen), ...center.slice(first),
      ...detail.filter(tile => !onScreen(tile)), ...coarse.filter(tile => !onScreen(tile))]
    wantedKeys = new Set(wanted.map(tileKey))
    for (const [id, { result }] of waiting) {
      if (wantedKeys.has(id)) continue
      result.bitmap.close()
      waiting.delete(id)
    }
    // A missing neighbor blocks new detail, not the tiles already under the camera.
    const retained = new Set<number>()
    for (const entry of cache.values()) {
      present(entry)
      const { tile, canvas } = entry
      if (tile.size < lastDepthSize && canvas.isConnected && onScreen(tile) &&
        scales.get(tile.size)!.classList.contains('ready')) retained.add(tile.size)
    }
    if (level >= 0 || !retained.size && ![...scales].some(([size, scale]) =>
      size >= lastDepthSize && size <= atlasTileSize && scale.classList.contains('ready') &&
      coversScreen(screen, size, cache))) layer.classList.remove('fine')
    for (const [size, scale] of scales) {
      if (!detail.length) hideScale(size)
      else if (size < lastDepthSize) {
        if (size === primarySize && micro?.ready) showScale(size)
        else if (!retained.has(size)) hideScale(size)
      } else if (size === primarySize || !scale.classList.contains('ready')) showScale(size)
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
    nearbyDetail(x: number, y: number, radius: number): Point | undefined {
      if (!micro?.ready || !layer.classList.contains('fine') || !fades.canFocus(primarySize)) return
      const shown = [...cache.values()].filter(entry => entry.canvas.isConnected)
      return nearestDetail(shown, primarySize, x, y, radius, screen)
    },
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
