import { touches, type Scar } from '../generation/scars.ts'
import type { Town } from '../kingdom.ts'
import { projection } from '../world-core.ts'
import { animateAccent } from './ambient-motion.ts'
import type { Accent } from './ambient-patches.ts'
import type { WorldLayout } from '../generation/campaign-base.ts'
import type { Area, Kingdom } from '../generation/campaign.ts'
import { atlasOverlaps, minAtlasZoom, type AtlasBounds, type AtlasView } from '../input/atlas.ts'
import { LoadError } from '../lazy.ts'
import { preferences } from '../preferences.ts'

import {
  atlasStep, atlasTileLevel, atlasTileSize, coversScreen, districtStep, intermediateSteps, overviewStep,
  tileBounds, tileKey, tileRange, tilesFor, tileStep, worldTileApron, type Tile,
} from './atlas-tiles.ts'
import type { Point, View } from '../world.ts'
import { approachDepth, terrainContact, terrainDepth } from './atlas-depth.ts'
import { districtArt, type Settlement } from './settlement-art.ts'
import { loadSheet } from './sheets.ts'
import { groveExtent } from './landscape-layout.ts'

const cacheMargin = 48
const districtTileSize = atlasTileSize * districtStep
const mapWorkerGraceMs = 1600
const retryDelays = [1000, 4000]

function backupStep(step: number) {
  return step < 1 ? 1 : Math.min(overviewStep, step * 4)
}

type Sketch = { bitmap: ImageBitmap, step: number, x: number, y: number }
type CachedTile = { tile: Tile, canvas: HTMLCanvasElement, art: DistrictArt[], depth?: Int16Array, accents?: Accent[], retry?: { at: number, attempt: number } }
type TileResult = { bitmap: ImageBitmap, settlements: Settlement[], depth?: Int16Array, accents?: Accent[], incomplete: boolean }
type PaintJob = Tile & { revision: number }
export type DistrictArt = ReturnType<typeof districtArt>

export function landscape(layer: Element, seed: number, layout: WorldLayout, onDistrict: (art: DistrictArt) => void) {
  let revision = 0
  const workers = new Map<Worker, PaintJob | undefined>()
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let paused = false
  let motionPaused = false
  const cache = new Map<string, CachedTile>()
  const waiting = new Map<string, { tile: PaintJob, result: TileResult }>()
  const sheets = new Map<Settlement['race'], ImageBitmap | undefined>()
  const artBySite = new Map<number, DistrictArt>()
  const districts = new Map<number, DistrictArt>()
  const scales = new Map<number, HTMLDivElement>()
  function addScale(step: number) {
    const size = atlasTileSize * step
    const scale = document.createElement('div')
    if (size === atlasTileSize) scale.className = 'native'
    scale.style.zIndex = String((step >= overviewStep ? 0 : 30) - scales.size)
    scales.set(size, scale)
    layer.append(scale)
  }
  const lastLevel = atlasTileLevel(minAtlasZoom)
  for (let level = -2; level <= lastLevel; level++) {
    const step = 2 ** level
    const detail = intermediateSteps.get(step)
    if (detail) addScale(detail.step)
    addScale(step)
  }
  let overviewReady = false
  let altered = false
  const invalidated = new WeakSet<Worker>()
  const stale = new WeakSet<CachedTile>()
  const landed: Scar[] = []
  const landingAreas: Area[] = []
  let wanted: Tile[] = []
  let wantedKeys = new Set<string>()
  let key = ''
  let screen: AtlasBounds
  let visible: AtlasBounds
  let primarySize = atlasTileSize
  let zoomStep: number | undefined
  let expanding = false
  let connectPainter: Kingdom['connectPainter'] | undefined
  let latest: { promise: Promise<void>, resolve: () => void, reject: (reason: Error) => void } | undefined

  const cores = navigator.hardwareConcurrency || 2
  const battleCapacity = Math.min(3, Math.max(1, cores - 1))
  const mapCapacity = Math.max(battleCapacity, Math.min(6, Math.floor(cores / 2)))
  let capacity = battleCapacity
  let releaseTimer: number | undefined
  let retryTimer: number | undefined

  function releaseIdleWorkers() {
    if (releaseTimer !== undefined || workers.size <= capacity) return
    for (const [worker, tile] of [...workers].slice(capacity)) {
      if (tile) continue
      worker.terminate()
      workers.delete(worker)
    }
  }

  // Limit new work immediately, but keep the extra painters warm for a quick reversal.
  function setCapacity(next: number) {
    if (capacity === next) return
    capacity = next
    window.clearTimeout(releaseTimer)
    releaseTimer = undefined
    if (workers.size > capacity) {
      releaseTimer = window.setTimeout(() => {
        releaseTimer = undefined
        releaseIdleWorkers()
      }, mapWorkerGraceMs)
    }
  }

  function paintNext() {
    releaseIdleWorkers()
    if (retryTimer !== undefined) window.clearTimeout(retryTimer)
    retryTimer = undefined
    if (paused || !latest || !connectPainter) return
    if (!workers.size && !overviewReady) workers.set(startWorker(), undefined)
    // The camera can cross several levels between queue updates. Don't refill an obsolete queue.
    if (zoomStep !== undefined && primarySize !== zoomStep * atlasTileSize) return
    const busy = new Set([...workers.values()].flatMap(tile => tile ? [tileKey(tile)] : []))
    let pending = false
    let retry: Tile | undefined
    let due = Infinity
    for (const tile of wanted) {
      const id = tileKey(tile)
      const cached = cache.get(id)
      if (cached && !stale.has(cached)) {
        if (cached.retry && cached.retry.at < due) {
          due = cached.retry.at
          retry = tile
        }
        continue
      }
      pending = true
      if (waiting.has(id) || busy.has(id)) continue
      // Inspection layers need full coverage. Keep their leading edge warm on zoom-out.
      if (zoomStep !== undefined && !(expanding && zoomStep < 1) && !atlasOverlaps(tileBounds(tile), screen)) continue
      const idle = [...workers].find(([, current], index) => index < capacity && !current)
      if (!idle && workers.size >= capacity) return
      const worker = idle?.[0] ?? startWorker()
      workers.set(worker, { ...tile, revision })
      worker.postMessage(zoomStep !== undefined && tile.size > districtTileSize ? { ...tile, zooming: true } : tile)
      busy.add(id)
    }
    if (pending) return
    if (overviewReady || wanted.length) latest.resolve()
    // Visible coverage and camera changes take precedence over improving a usable tile.
    if (!retry || busy.size) return
    const delay = due - performance.now()
    if (delay > 0) retryTimer = window.setTimeout(paintNext, delay)
    else {
      const worker = workers.keys().next().value!
      workers.set(worker, { ...retry, revision })
      worker.postMessage(retry)
    }
  }

  function fail(error: Error) {
    window.clearTimeout(releaseTimer)
    releaseTimer = undefined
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
        + (event.message || 'the painter failed to load. Check your connection and reload the page.'), { cause: event }))
    }
    started.onmessage = ({ data }: MessageEvent<TileResult | Sketch | 'cancelled'>) => {
      if (data === 'cancelled' || !('step' in data) && invalidated.has(started)) {
        invalidated.delete(started)
        if (data !== 'cancelled') data.bitmap.close()
        workers.set(started, undefined)
        paintNext()
        return
      }
      if ('step' in data) {
        const { bitmap, step } = data
        if (step === 16 && altered) return bitmap.close()
        const canvas = document.createElement('canvas')
        canvas.className = step === 16 ? 'atlas-sketch capital' : 'atlas-sketch'
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        canvas.style.left = data.x + 'px'
        canvas.style.top = data.y + 'px'
        canvas.style.transform = 'translate(-50%, -50%) scale(' + step + ')'
        canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(bitmap)
        if (step === overviewStep) {
          const previous = layer.querySelector('.atlas-sketch.overview')
          canvas.classList.add('overview')
          if (previous) previous.replaceWith(canvas)
          else {
            layer.append(canvas)
            fadeIn(canvas)
          }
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
    if (!workers.size && !overviewReady) started.postMessage({ seed, layout })
    connectPainter?.(started)
    // The planner only knows committed casts. New painters also need the shower so far.
    if (landed.length) started.postMessage({ scars: landed, overview: false })
    return started
  }

  function fadeIn(canvas: HTMLCanvasElement) {
    if (!layer.closest('[hidden]') && !reducedMotion.matches) canvas.animate([{ opacity: 0 }, { opacity: 1 }], 220)
  }

  let depthSize = primarySize
  let terrainReady = false
  let visibleDepth = false
  let depth: ReturnType<typeof terrainDepth> = () => undefined
  const changed = new Set<number>()

  // Keep the terrain bitmaps immutable. Only visible accents get compositor layers.
  const active = new Map<Accent, { node: HTMLElement, pulse: Animation }>()
  function syncAccents() {
    const enabled = depthSize < atlasTileSize && preferences.effects && !paused && !motionPaused && !document.hidden && !reducedMotion.matches
    if (!enabled && !active.size) return
    const step = tileStep(depthSize)
    const points: { accent: Accent, x: number, y: number, hash: number }[] = []
    if (enabled) for (const { tile, accents, canvas, retry } of cache.values()) {
      if (!accents?.length || tile.size !== depthSize || retry || !canvas.isConnected || !atlasOverlaps(tileBounds(tile), screen)) continue
      for (const accent of accents) {
        const x = tile.left + (accent.x - worldTileApron) * step
        const y = tile.top + (accent.y - worldTileApron) * step
        const pose = 'pose' in accent ? accent.pose : undefined
        const surf = accent.kind === 'surf'
        const dx = surf ? accent.dx : 0, dy = surf ? accent.dy : 0
        if (x + ((pose?.width ?? 32) - Math.min(0, dx)) * step <= screen.left || x >= screen.right + Math.max(8, dx) * step ||
          y + ((pose?.height ?? 8) - Math.min(0, dy)) * step <= screen.top || y >= screen.bottom + 22 * step) continue
        const priority = surf ? 12 : accent.kind === 'crown' || accent.kind === 'foam' ? 3 : 1
        points.push({ accent, x, y, hash: accent.hash / priority })
      }
    }
    // Bound layer count even on wide screens. World order is independent of tile arrival.
    if (points.length > 32) {
      points.sort((a, b) => a.hash - b.hash)
      // Keep all visible fragments of a plant together across tile seams.
      let count = 32
      while (count && points[count - 1].hash === points[count].hash) count--
      points.length = count
    }
    for (const [accent, { node, pulse }] of active) {
      if (points.some(point => point.accent === accent)) continue
      pulse.cancel()
      node.remove()
      active.delete(accent)
    }
    for (const { accent, x, y } of points) {
      if (!active.has(accent)) active.set(accent, animateAccent(scales.get(depthSize)!, accent, x, y, step))
    }
  }
  reducedMotion.onchange = syncAccents
  document.addEventListener('visibilitychange', syncAccents)
  document.addEventListener('change', event => {
    if (event.target instanceof HTMLInputElement && event.target.id === 'effects') syncAccents()
  })

  function refreshDepth(added: Tile | undefined) {
    const visibleSize = [...scales].find(([, scale]) => scale.classList.contains('ready'))?.[0]
    const size = visibleSize ?? Math.max(primarySize, atlasTileSize)
    const shown = visibleSize !== undefined
    if (depthSize !== size || visibleDepth !== shown) {
      visibleDepth = shown
      layer.classList.toggle('fine', size < atlasTileSize)
      depthSize = size
      syncAccents()
      for (const id of districts.keys()) changed.add(id)
    } else if (!changed.size && added?.size !== size) return
    depth = visibleDepth ? terrainDepth(cache, size) : () => undefined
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

  function present(id: string, { tile, canvas, art }: CachedTile) {
    // The native backup ring extends beyond the inspection crop. Keep it opaque for zoom-out.
    const nativeBackup = tile.size === atlasTileSize && wantedKeys.has(id)
    if (!nativeBackup && !atlasOverlaps(tileBounds(tile), visible)) {
      canvas.remove()
      return
    }
    if (canvas.isConnected || tile.size < primarySize) return
    const scale = scales.get(tile.size)!
    scale.append(canvas)
    if (!scale.classList.contains('ready')) return
    showDistricts(art)
    return canvas
  }

  // Paint and occlusion must switch together, including while requests are throttled.
  function complete(entry: CachedTile) {
    // A missing ridge sheet still leaves a painted mountain and matching depth.
    return entry.canvas.isConnected && (!entry.retry || entry.tile.size >= atlasTileSize)
  }

  function previewStep(zoom: number) {
    // Keep an already sharp intermediate layer when moving within its band.
    const step = atlasStep(zoom)
    return primarySize === step * atlasTileSize ? step : 2 ** atlasTileLevel(zoom)
  }

  function updateScreen(view: AtlasView, width: number, height: number, previousZoom: number) {
    if (view.zoom !== previousZoom) {
      expanding = view.zoom < previousZoom
      const step = previewStep(view.zoom)
      if (step !== zoomStep && step * atlasTileSize !== primarySize) {
        const backup = backupStep(step)
        for (const [worker, tile] of workers) {
          if (tile && tileStep(tile.size) !== step && tileStep(tile.size) !== backup) worker.postMessage('cancel')
        }
      }
      zoomStep = step
    }
    const w = width / (2 * view.zoom), h = height / (2 * view.zoom)
    screen = { left: view.x - w, right: view.x + w, top: view.y - h, bottom: view.y + h }
    for (const [size, scale] of scales) {
      if (size >= atlasTileSize) break
      if (scale.classList.contains('ready') && !coversScreen(screen, size, cache, complete)) {
        scale.classList.remove('ready')
      }
    }
    const previous = depthSize
    refreshDepth(undefined)
    if (depthSize === previous) syncAccents()
  }

  function reveal(size: number) {
    const scale = scales.get(size)!
    const shown = scale.classList.contains('ready')
    if (!shown) scale.classList.add('ready')
    // Replace the opening field and its trees together, without flashing the coarser layer below.
    if (!terrainReady && size <= districtTileSize && size === Math.max(primarySize, atlasTileSize)) {
      terrainReady = true
      for (const animation of scale.getAnimations()) animation.finish()
    }
    if (shown) return
    for (const { tile, canvas, art } of cache.values()) {
      if (tile.size === size && canvas.isConnected) showDistricts(art)
    }
  }

  // The native atlas includes the same trees as WebGL. Keep it under the entire
  // inspection fade, even when the last visible tile to arrive is native.
  function showScale(size: number) {
    if (size < primarySize) return
    if (primarySize < atlasTileSize && size <= atlasTileSize) {
      if (!coversScreen(screen, atlasTileSize, cache, complete)) return
      reveal(atlasTileSize)
      if (size === atlasTileSize) size = primarySize
    }
    if (!coversScreen(screen, size, cache, complete)) return
    if (size === primarySize) {
      for (const [other, layer] of scales) if (other < size) layer.classList.remove('ready')
    }
    reveal(size)
  }

  function trim() {
    if (cache.size <= wanted.length + cacheMargin) return
    // A zoom-out can shrink the cache budget before the new scale finishes painting.
    const unused = [...cache].filter(([id, { tile, canvas }]) => !wantedKeys.has(id) &&
      !(tile.size < primarySize && canvas.isConnected && scales.get(tile.size)!.classList.contains('ready')))
    unused.sort(([, a], [, b]) => Number(a.canvas.isConnected) - Number(b.canvas.isConnected))
    let removedAccent = false
    for (const [id, { canvas, accents }] of unused) {
      if (canvas.isConnected && !reducedMotion.matches && !layer.closest('[hidden]')) {
        canvas.animate([{ opacity: 0 }], 220).onfinish = () => canvas.remove()
      } else canvas.remove()
      cache.delete(id)
      if (accents?.some(accent => active.has(accent))) removedAccent = true
      if (cache.size <= wanted.length + cacheMargin) break
    }
    if (removedAccent) syncAccents()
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
    const cached = cache.get(id)
    if (!wantedKeys.has(id)) result.bitmap.close()
    else if (cached?.retry && !stale.has(cached)) {
      if (result.incomplete) {
        result.bitmap.close()
        cached.retry = retryAfter(cached.retry.attempt + 1)
      } else {
        cached.canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(result.bitmap)
        cached.depth = result.depth
        cached.accents = result.accents
        cached.retry = undefined
        showScale(tile.size)
        if (tile.size === depthSize) {
          showDistricts(cached.art)
          if (cached.accents?.length) syncAccents()
        }
        refreshDepth(tile)
      }
    } else {
      for (const { race } of result.settlements) if (!sheets.has(race)) requestSheet(race)
      waiting.set(id, { tile, result })
      publish(tile, result)
    }
    paintNext()
  }

  function retryAfter(attempt: number) {
    return { attempt, at: performance.now() + (retryDelays[attempt] ?? Infinity) }
  }

  function publish(tile: PaintJob, { bitmap: data, settlements, depth, accents, incomplete }: TileResult) {
    if (settlements.some(layout => !sheets.get(layout.race))) return
    const id = tileKey(tile)
    const art = settlements.map(layout => {
      const current = artBySite.get(layout.id)
      if (current) {
        if (current.refresh(layout, tile.revision)) changed.add(layout.id)
        return current
      }
      const item = districtArt(layout, sheets.get(layout.race)!, tile.revision)
      artBySite.set(layout.id, item)
      return item
    })
    const previous = cache.get(id)
    const canvas = previous?.canvas ?? document.createElement('canvas')
    canvas.width = data.width
    canvas.height = data.height
    const step = tileStep(tile.size)
    const apron = worldTileApron * step
    canvas.style.left = tile.left - apron + 'px'
    canvas.style.top = tile.top - apron + 'px'
    canvas.style.transform = 'scale(' + step + ')'
    if (tile.size > atlasTileSize) canvas.classList.add('atlas-regional')
    canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(data)
    const entry = { tile, canvas, art, depth, accents, retry: incomplete ? retryAfter(0) : undefined }
    waiting.delete(id)
    cache.set(id, entry)
    const added = present(id, entry)
    if (added) fadeIn(added)
    showScale(tile.size)
    if (tile.size === depthSize) {
      if (previous) showDistricts(art)
      if (previous?.accents?.length || accents?.length && added) syncAccents()
    }
    refreshDepth(depth || previous?.depth ? tile : undefined)
    trim()
  }

  // Resolves when the requested view is painted or replaced by another view.
  function request(view: AtlasView, width: number, height: number, step: number): Promise<void> {
    const primary = tileRange(view, width, height, step)
    const backup = tileRange(view, width, height, backupStep(step))
    const next = Object.values(primary).concat(Object.values(backup)).join(',')
    if (next === key && latest) {
      if (primarySize <= districtTileSize && (depthSize !== primarySize || !scales.get(primarySize)!.classList.contains('ready'))) {
        showScale(primarySize)
        refreshDepth(undefined)
      }
      paintNext()
      return latest.promise
    }

    key = next
    if (visible && !atlasOverlaps(visible, screen)) {
      for (const scale of scales.values()) scale.classList.remove('ready')
    }
    // Below the coarsest tile band, the overview itself supplies the land.
    if (landed.length && step >= overviewStep && tileStep(primarySize) < overviewStep) {
      workers.keys().next().value?.postMessage({ scars: [], overview: true })
    }
    primarySize = primary.size
    setCapacity(primarySize > districtTileSize ? mapCapacity : battleCapacity)
    visible = {
      left: primary.left * primary.size, top: primary.top * primary.size,
      right: (primary.right + 1) * primary.size, bottom: (primary.bottom + 1) * primary.size,
    }
    const detail = tilesFor(primary, view)
    const coarse = tileStep(primary.size) < overviewStep ? tilesFor(backup, view) : []
    const onScreen = (tile: Tile) => atlasOverlaps(tileBounds(tile), screen)
    const ordered = scales.get(primarySize)!.classList.contains('ready') ? [detail, coarse] : [coarse, detail]
    wanted = [...ordered.flatMap(tiles => tiles.filter(onScreen)),
      ...detail.filter(tile => !onScreen(tile)), ...coarse.filter(tile => !onScreen(tile))]
    wantedKeys = new Set(wanted.map(tileKey))
    for (const [worker, tile] of workers) {
      if (tile && !wantedKeys.has(tileKey(tile))) worker.postMessage('cancel')
    }
    for (const [id, { result }] of waiting) {
      if (wantedKeys.has(id)) continue
      result.bitmap.close()
      waiting.delete(id)
    }
    for (const [id, entry] of cache) {
      if (entry.retry?.at === Infinity && !wantedKeys.has(id)) entry.retry = retryAfter(0)
      present(id, entry)
    }
    for (const [size, scale] of scales) {
      if (size === primarySize || !scale.classList.contains('ready')) showScale(size)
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

  function hideOpening() {
    altered = true
    layer.querySelector('.atlas-sketch.capital')?.remove()
  }

  function invalidate(areas: readonly Area[], update: { scars: readonly Scar[] } | { town: Town }, preview = false) {
    revision++
    hideOpening()
    function affected({ size, left, top }: Tile) {
      const step = tileStep(size)
      if (step >= overviewStep) return false
      // The hit can remove a trunk in a neighboring tile whose crown shades this one.
      const pad = worldTileApron * step + ('scars' in update && step <= 32 ? groveExtent(step) : 0)
      return areas.some(area => touches(area, left - pad, (top - pad) / projection, left + size + pad, (top + size + pad) / projection))
    }
    const first = workers.keys().next().value
    for (const [worker, tile] of workers) {
      if (tile && affected(tile)) {
        invalidated.add(worker)
        worker.postMessage('cancel')
      }
      const overview = worker === first && (!preview || landed.length > 0 && tileStep(primarySize) >= overviewStep)
      worker.postMessage({ ...update, overview })
    }
    for (const [id, { tile, result }] of waiting) {
      if (!affected(tile)) continue
      result.bitmap.close()
      waiting.delete(id)
    }
    for (const [id, entry] of cache) {
      if (!affected(entry.tile)) continue
      // Keep the bitmap and its matching depth until their replacement arrives.
      if (landed.length && entry.canvas.isConnected) stale.add(entry)
      else {
        entry.canvas.remove()
        cache.delete(id)
      }
    }
    syncAccents()
    if (preview) return paintNext()
    key = ''
    depth = visibleDepth ? terrainDepth(cache, depthSize) : () => undefined
  }

  workers.set(startWorker(), undefined)
  return {
    landMeteors(impacts: readonly Scar[], areas: readonly Area[]) {
      landed.push(...impacts)
      landingAreas.push(...areas)
      invalidate(areas, { scars: impacts }, true)
    },
    cancelLandings() {
      if (!landed.length) return
      // A failed cast must discard the painters' speculative world, including cleared towns and ridges.
      landed.length = 0
      for (const worker of workers.keys()) connectPainter!(worker)
      invalidate(landingAreas, { scars: [] }, true)
      landingAreas.length = 0
    },
    scars(scars: readonly Scar[], areas: readonly Area[]) {
      invalidate(areas, { scars: scars.slice(landed.length) })
      landed.length = landingAreas.length = 0
    },
    rebuild(town: Town, area: Area) {
      artBySite.delete(town.id)
      districts.delete(town.id)
      changed.delete(town.id)
      invalidate([area], { town })
    },
    connect(connect: Kingdom['connectPainter'], altered: boolean) {
      if (altered) hideOpening()
      connectPainter = connect
      for (const worker of workers.keys()) connect(worker)
      paintNext()
    },
    updateScreen,
    request(view: AtlasView, width: number, height: number) {
      zoomStep = undefined
      return request(view, width, height, atlasStep(view.zoom))
    },
    preview(view: AtlasView, width: number, height: number) {
      return request(view, width, height, previewStep(view.zoom))
    },
    districts,
    get depth() { return depth },
    get terrainReady() { return terrainReady },
    inspectionPoint: (point: Point) => visibleDepth ? terrainContact(cache, depthSize, point) : point,
    get density() { return 1 / Math.min(districtStep, tileStep(depthSize)) },
    approachDepth(x: number, y: number, frame: View) {
      return visibleDepth ? approachDepth(cache, depthSize, x, y, frame) : undefined
    },
    setMotionPaused(value: boolean) {
      if (motionPaused === value) return
      motionPaused = value
      syncAccents()
    },
    pause() {
      paused = true
      syncAccents()
    },
    resume() {
      paused = false
      syncAccents()
      paintNext()
    },
  }
}
