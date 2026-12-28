import demons from '../generated/demons.webp'
import first from '../generated/first.webp'
import humans from '../generated/humans.webp'
import { LoadError } from '../lazy.ts'

// The first sheet is the human one with only the sprites for the opening battle and the interface.
const urls = { first, humans, demons }
export type SheetName = keyof typeof urls
const sheets = new Map<SheetName, Promise<ImageBitmap>>()

async function decode(name: SheetName): Promise<ImageBitmap> {
  const url = urls[name]
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    // On a slow connection Chrome fails response.blob() when the preload in index.html is still downloading.
    const image = new Blob([await response.arrayBuffer()], { type: 'image/webp' })
    return await createImageBitmap(image, { premultiplyAlpha: 'premultiply' })
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause)
    throw new LoadError(`Cannot load the ${name} sprites from ${url}: ${reason}. Check your connection and try again.`, { cause })
  }
}

export function loadSheet(name: SheetName): Promise<ImageBitmap> {
  const cached = sheets.get(name)
  if (cached) return cached
  const sheet = decode(name)
  sheets.set(name, sheet)
  // Let the next request retry a failed download.
  sheet.catch(() => sheets.delete(name))
  return sheet
}
