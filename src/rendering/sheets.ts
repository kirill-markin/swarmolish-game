import demons from '../generated/demons.webp'
import first from '../generated/first.webp'
import humans from '../generated/humans.webp'

// The first sheet is the human one with only the sprites for the opening battle and the interface.
const urls = { first, humans, demons }
export type SheetName = keyof typeof urls
const sheets = new Map<SheetName, Promise<ImageBitmap>>()

async function decode(name: SheetName): Promise<ImageBitmap> {
  const url = urls[name]
  const response = await fetch(url).catch(cause => {
    throw new Error(`Cannot download the ${name} sprites from ${url}. Check your connection and try again.`, { cause })
  })
  if (!response.ok) throw new Error(`Cannot download the ${name} sprites from ${url}: HTTP ${response.status}`)
  return createImageBitmap(await response.blob(), { premultiplyAlpha: 'premultiply' })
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
