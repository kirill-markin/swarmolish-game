import demons from '../generated/demons.webp'
import humans from '../generated/humans.webp'
import first from '../generated/first.webp'
import humansStart from '../generated/humans-start.webp'
import demonsStart from '../generated/demons-start.webp'
import humansUnits from '../generated/humans-units.webp'
import demonsUnits from '../generated/demons-units.webp'
import humansPortraits from '../generated/humans-portraits.webp?no-inline'
import demonsPortraits from '../generated/demons-portraits.webp?no-inline'
import type { Race } from '../content/races.ts'
import { LoadError } from '../lazy.ts'

const urls = {
  first, humans, demons,
  'humans-start': humansStart, 'demons-start': demonsStart,
  'humans-units': humansUnits, 'demons-units': demonsUnits,
  'humans-portraits': humansPortraits, 'demons-portraits': demonsPortraits,
}
export type SheetName = keyof typeof urls
export type UnitSheet = Readonly<{ race: Race, bitmap: ImageBitmap, starter: boolean }>

declare global {
  interface Window { preloadedSheets?: Partial<Record<SheetName, Promise<Response>>> }
}

const sheets = new Map<SheetName, Promise<ImageBitmap>>()

async function decode(name: SheetName): Promise<ImageBitmap> {
  const started = window.preloadedSheets?.[name]
  if (started) delete window.preloadedSheets![name]
  const url = urls[name]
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
