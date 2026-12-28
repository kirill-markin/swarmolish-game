export type Tile = { left: number, top: number, size: number }
const size = 256

export function landscape(layer: Element, seed: number) {
  const worker = new Worker(new URL('./atlas.worker.ts', import.meta.url), { type: 'module' })
  worker.postMessage(seed)
  worker.onerror = e => { throw new Error('World map generation failed: ' + e.message) }
  const cache = new Map<string, HTMLCanvasElement>()
  const wanted = new Map<string, Tile>()
  let active: string | undefined
  function request() {
    if (active) return
    for (const [key, tile] of wanted) {
      if (cache.has(key)) continue
      active = key
      worker.postMessage(tile)
      return
    }
  }
  worker.onmessage = ({ data }: MessageEvent<ImageBitmap>) => {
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
    request()
  }
  return (x: number, y: number, w: number, h: number) => {
    const pending = []
    const distance = (t: Tile) => (t.left + size / 2 - x) ** 2 + (t.top + size / 2 - y) ** 2
    for (let j = Math.floor((y - h) / size) - 1; j <= Math.floor((y + h) / size) + 1; j++) {
      for (let i = Math.floor((x - w) / size) - 1; i <= Math.floor((x + w) / size) + 1; i++) {
        pending.push({ left: i * size, top: j * size, size })
      }
    }
    wanted.clear()
    for (const tile of pending.sort((a, b) => distance(a) - distance(b))) {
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
    request()
  }
}
