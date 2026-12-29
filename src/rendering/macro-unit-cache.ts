import type { Race } from '../content/races.ts'
import type { UnitArt } from '../content/units.ts'
import type { MacroPage } from './macro-unit.ts'
import type { MacroLayout } from './macro-unit-layout.ts'
import { unitFrames, unitViews } from './unit-sheet.ts'

export { macroPose, drawMacroUnit } from './macro-unit.ts'
export type { MacroCamera, MacroClock, MacroPage, MacroPart, MacroPose } from './macro-unit.ts'

export type MacroType = { race: Race, art: UnitArt }
type Request = {
  key: string, type?: MacroType, controller: AbortController, started: boolean,
  page?: MacroPage, image?: ImageBitmap, retry?: number
}

const pages = import.meta.glob<string>('../generated/*-macro.webp', { import: 'default', eager: true, query: '?url&no-inline' })
const tables = import.meta.glob<string>('../generated/*-macro.json', { import: 'default', eager: true, query: '?url&no-inline' })

async function asset(url: string, key: string, signal: AbortSignal) {
  if (!url) throw new RangeError('Missing macro unit asset ' + key)
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Cannot load ${key}: HTTP ${response.status} at ${url}`)
  return response
}

async function load(entry: Request) {
  const { key, type, controller: { signal } } = entry
  const prefix = '../generated/' + key + '-macro'
  const attempt = new AbortController()
  const paired = AbortSignal.any([signal, attempt.signal])
  const downloads = [
    asset(pages[prefix + '.webp'], key, paired).then(r => r.blob()),
    type && asset(tables[prefix + '.json'], key, paired).then(async response => {
      const layout: MacroLayout = await response.json()
      if (layout.poses.length !== unitFrames * unitViews || layout.drawings.length !== 33) {
        throw new RangeError('Invalid macro unit layout ' + key)
      }
      return layout
    }),
  ] as const
  const [blob, layout] = await Promise.all(downloads).catch(async error => {
    attempt.abort()
    await Promise.allSettled(downloads)
    throw error
  })
  signal.throwIfAborted()
  const image = await createImageBitmap(blob, { premultiplyAlpha: 'premultiply' })
  if (signal.aborted) {
    image.close()
    return
  }
  entry.image = image
  if (type && layout) entry.page = { ...type, image, layout }
}

const name = (race: Race, art: UnitArt) => race + '-' + art

// Keep the focus first, including on the frame that changes subject. Decoding
// cannot be aborted, so count obsolete jobs until their bitmaps have closed.
export function macroUnits(redraw: () => void) {
  const entries = new Map<string, Request>()
  let active = 0
  function pump() {
    for (const entry of entries.values()) {
      if (active >= 2) break
      if (entry.started || entry.retry !== undefined && performance.now() < entry.retry) continue
      entry.started = true
      active++
      void load(entry).catch(error => {
        if (entry.controller.signal.aborted) return
        console.warn('Macro unit unavailable', { key: entry.key, error })
        entry.retry = performance.now() + 10000
        entry.started = false
      }).finally(() => {
        active--
        pump()
        if (!entry.controller.signal.aborted) redraw()
      })
    }
  }
  function sync(visible: readonly MacroType[], focus?: MacroType) {
    const wanted = new Map<string, MacroType | undefined>()
    if (focus) {
      wanted.set(name(focus.race, focus.art), focus)
      wanted.set('gaze', undefined)
    }
    for (const type of visible) {
      if (wanted.size === (focus ? 4 : 3)) break
      wanted.set(name(type.race, type.art), type)
    }
    for (const [key, request] of entries) {
      if (wanted.has(key)) continue
      request.controller.abort()
      request.image?.close()
      entries.delete(key)
    }
    for (const [key, type] of wanted) {
      const current = entries.get(key)
      if (current) entries.delete(key)
      entries.set(key, current ?? { key, type, controller: new AbortController(), started: false })
    }
    pump()
  }
  return {
    sync,
    page: (race: Race, art: UnitArt) => entries.get(name(race, art))?.page,
    gaze: () => entries.get('gaze')?.image,
    dispose: () => sync([]),
  }
}
