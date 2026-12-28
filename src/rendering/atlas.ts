import type { CampaignLayout } from '../generation/campaign-base.ts'
import { LoadError } from '../lazy.ts'

export type Tile = { left: number, top: number, size: number }
const size = 256

export function landscape(layer: Element, seed: number, layout: CampaignLayout) {
  let worker: Worker | undefined
  let paused = false
  const cache = new Map<string, HTMLCanvasElement>()
  const wanted = new Map<string, Tile>()
  let active: string | undefined
  let latest: { resolve: () => void, reject: (reason: Error) => void } | undefined
  function paintNext() {
    if (active || paused) return
    for (const [key, tile] of wanted) {
      if (cache.has(key)) continue
      active = key
      worker ??= startWorker()
      worker.postMessage(tile)
      return
    }
    latest?.resolve()
  }
  function startWorker(): Worker {
    const started = new Worker(new URL('./atlas.worker.ts', import.meta.url), { type: 'module' })
    started.onerror = event => {
      // Only the view that needs this land should show the failure.
      event.preventDefault()
      // Start afresh on the next request.
      started.terminate()
      worker = active = undefined
      latest?.reject(new LoadError('Cannot paint the world map: '
        + (event.message || 'the painter failed to load. Check your connection and reload the page.')))
    }
    started.onmessage = receive
    started.postMessage({ seed, layout })
    return started
  }
  function receive({ data }: MessageEvent<ImageBitmap>) {
    const key = active!
    active = undefined
    const tile = wanted.get(key)
    if (tile) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      canvas.style.left = tile.left + 'px'
      canvas.style.top = tile.top + 'px'
      canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(data)
      cache.set(key, canvas)
      layer.append(canvas)
    } else data.close()
    paintNext()
  }
  // Resolves once these tiles are painted or another view replaces them. Rejects if the painter fails.
  function request(x: number, y: number, w: number, h: number): Promise<void> {
    latest?.resolve()
    const settled = new Promise<void>((resolve, reject) => { latest = { resolve, reject } })
    const pending = []
    const distance = (t: Tile) => (t.left + size / 2 - x) ** 2 + (t.top + size / 2 - y) ** 2
    // The outer ring only shows once the player pans, so it waits for the whole view.
    const offscreen = ({ left, top }: Tile) =>
      Number(left + size <= x - w || left >= x + w || top + size <= y - h || top >= y + h)
    for (let j = Math.floor((y - h) / size) - 1; j <= Math.floor((y + h) / size) + 1; j++) {
      for (let i = Math.floor((x - w) / size) - 1; i <= Math.floor((x + w) / size) + 1; i++) {
        pending.push({ left: i * size, top: j * size, size })
      }
    }
    wanted.clear()
    for (const tile of pending.sort((a, b) => offscreen(a) - offscreen(b) || distance(a) - distance(b))) {
      const key = tile.left + ',' + tile.top
      wanted.set(key, tile)
      const canvas = cache.get(key)
      if (canvas && !canvas.isConnected) layer.append(canvas)
    }
    for (const [key, canvas] of cache) {
      if (wanted.has(key)) continue
      canvas.remove()
      if (cache.size > wanted.size + 32) cache.delete(key)
    }
    paintNext()
    return settled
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
