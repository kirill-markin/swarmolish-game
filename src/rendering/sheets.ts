import { catalogResource } from '../locale/en/loading.ts'
import first from '../generated/first.webp'
import humansStart from '../generated/humans-start.webp'
import demonsStart from '../generated/demons-start.webp'
import type { Race } from '../content/races.ts'
import { lazy, LoadError } from '../lazy.ts'

const opening = {
  first,
  'humans-start': humansStart, 'demons-start': demonsStart,
}
const full = lazy(catalogResource, () => import('./full-sheets.ts'))
export type SheetName = keyof typeof opening | keyof typeof import('./full-sheets.ts').urls
export type UnitSheet = Readonly<{ race: Race, bitmap: ImageBitmap, starter: boolean }>

declare global {
  interface Window { preloadedSheets?: Partial<Record<SheetName, Promise<Response>>> }
}

const sheets = new Map<SheetName, Promise<ImageBitmap>>()

async function decode(name: SheetName): Promise<ImageBitmap> {
  const started = window.preloadedSheets?.[name]
  if (started) delete window.preloadedSheets![name]
  const url = name === 'first' || name === 'humans-start' || name === 'demons-start'
    ? opening[name] : (await full()).urls[name]
  try {
    const response = await (started ?? fetch(url))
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
  sheet.catch(() => sheets.delete(name))
  return sheet
}

export async function loadUnits(race: Race, starter: boolean): Promise<UnitSheet> {
  return { race, bitmap: await loadSheet(`${race}-${starter ? 'start' : 'units'}`), starter }
}
