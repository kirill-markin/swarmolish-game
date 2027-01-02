import type { Frame } from '../src/analytics-schema.ts'
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'

export interface MapBucket {
  get(key: string): Promise<{ uploaded: Date, text(): Promise<string> } | null>
}

export async function sourceMap(bucket: MapBucket, build: string, file: string) {
  if (!/^[a-f0-9]{12}$/.test(build)) return null
  const object = await bucket.get(build + '/' + file + '.map')
  if (!object) return null
  const data = JSON.parse(await object.text())
  const map = new TraceMap(data)
  return ({ line, column }: Frame) => {
    const point = originalPositionFor(map, { line, column: column - 1 })
    if (!point.source) return null
    const path = point.source.replace(/^(\.\.\/)+/, '')
    const location = path + ':' + point.line + ':' + (point.column + 1)
    const anchor = data.x_lines?.[map.sources.indexOf(point.source)]?.[point.line - 1]
    return { location, key: anchor ? path + '@' + anchor + ':' + point.column : location, published: object.uploaded.getTime() }
  }
}

export async function resolveFrames({ MAPS }: { MAPS: MapBucket }, build: string, frames: readonly Frame[]) {
  const sources = new Map<string, Awaited<ReturnType<typeof sourceMap>>>()
  const locations: (string | null)[] = []
  for (const frame of frames) {
    if (!sources.has(frame.file)) sources.set(frame.file, await sourceMap(MAPS, build, frame.file))
    locations.push(sources.get(frame.file)?.(frame)?.location ?? null)
  }
  return locations
}
