import type { Race } from '../content/races.ts'
import { architectureIndex, type Structure } from './close-architecture.ts'
import { unitPageWidth } from './unit-sheet.ts'

type Frame = { u: number, v: number, strip?: number }
type Crop = { image: ImageBitmap, x: number, y: number, scale: number }
export type PreviewDetail = (frame: Frame) => Crop | undefined

// A preview can stay on screen while interactions are locked. Keep only the
// visible frame crops, never entire sheets of animation or a 4× city bitmap.
export async function previewDetail(race: Race | 'shared', frames: Frame[], signal: AbortSignal, show: (detail: PreviewDetail) => void) {
  signal.throwIfAborted()
  const { tiles, fine, ready } = architectureIndex(race)
  await ready
  const lookupTile = (key: number) => fine.get(key) ?? tiles.get(key)
  const pages = new Map<Structure, Set<number>>()
  const address = ({ u, v, strip }: Frame) => v * unitPageWidth + u - (strip ?? 0)
  for (const frame of frames) {
    const key = address(frame)
    const tile = lookupTile(key)
    if (!tile) continue
    if (!pages.has(tile.page)) pages.set(tile.page, new Set())
    pages.get(tile.page)!.add(key)
  }
  const crops = new Map<number, Crop>()
  function clear() {
    for (const crop of crops.values()) crop.image.close()
    crops.clear()
  }
  signal.throwIfAborted()
  signal.addEventListener('abort', clear, { once: true })
  const lookup = (frame: Frame) => crops.get(address(frame))
  const queue = pages.entries()
  async function load() {
    for (const [page, keys] of queue) {
      const response = await fetch(page.url, { signal })
      if (!response.ok) throw new Error('Cannot load ' + page.url + ': HTTP ' + response.status)
      const image = await createImageBitmap(await response.blob())
      try {
        for (const key of keys) {
          signal.throwIfAborted()
          const { index: slot, left, top, right, bottom } = lookupTile(key)!
          const crop = await createImageBitmap(image, page.frames[slot * 6], page.frames[slot * 6 + 1],
            Math.round((right - left) * page.scale), Math.round((bottom - top) * page.scale))
          if (signal.aborted) crop.close()
          else crops.set(key, { image: crop, x: left, y: top, scale: page.scale })
        }
      } finally {
        image.close()
      }
      if (!signal.aborted) show(lookup)
    }
  }
  await Promise.all([load(), load()])
}
