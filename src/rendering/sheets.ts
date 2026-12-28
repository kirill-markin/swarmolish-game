import demons from '../generated/demons.webp'
import first from '../generated/first.webp'
import humans from '../generated/humans.webp'
import { LoadError } from '../lazy.ts'

// The first sheet is the human one with only the sprites for the opening battle and the interface.
const urls = { first, humans, demons }
export type SheetName = keyof typeof urls

declare global {
  // The first sheet, which index.html requests before this script arrives.
  interface Window { firstSheet?: Promise<Response> }
}

const sheets = new Map<SheetName, Promise<ImageBitmap>>()

function download(name: SheetName): Promise<Response> {
  const started = name === 'first' ? window.firstSheet : undefined
  // Another attempt needs a new request.
  if (started) window.firstSheet = undefined
  return started ?? fetch(urls[name])
}

async function decode(name: SheetName): Promise<ImageBitmap> {
  const url = urls[name]
  try {
    const response = await download(name)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await createImageBitmap(await response.blob(), { premultiplyAlpha: 'premultiply' })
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
