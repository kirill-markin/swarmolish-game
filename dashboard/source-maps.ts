import type { Frame } from '../src/analytics-schema.ts'
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'

export interface MapBucket {
  get(key: string): Promise<{ text(): Promise<string> } | null>
}

export async function resolveFrames({ MAPS }: { MAPS: MapBucket }, build: string, frames: readonly Frame[]) {
  const sources = new Map<string, TraceMap | null>()
  const locations: (string | null)[] = []
  for (const { file, line, column } of frames) {
    if (!/^[a-f0-9]{12}$/.test(build)) {
      locations.push(null)
      continue
    }
    if (!sources.has(file)) {
      const object = await MAPS.get(build + '/' + file + '.map')
      sources.set(file, object && new TraceMap(await object.text()))
    }
    const map = sources.get(file)
    const point = map && originalPositionFor(map, { line, column: column - 1 })
    locations.push(point?.source ? point.source.replace(/^(\.\.\/)+/, '') + ':' + point.line + ':' + (point.column + 1) : null)
  }
  return locations
}
