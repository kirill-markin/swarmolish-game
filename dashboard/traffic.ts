import { bestiaryHtml, playHtml, rootHtml, singleZone, timestamp, zoneQuery } from '../scripts/analytics-zone.ts'
import type { PageLoads } from './overview.ts'

export interface TrafficEnv {
  SWARMOLISH_ZONE_ID: string
  SWARMOLISH_ZONE_READ_TOKEN: string
  SWARMOLISH_PLAY_LAUNCHED_AT: string
}

const loads = (filter: string) => `httpRequestsAdaptiveGroups(limit: 1, filter: { ${filter} }) { count }`
const query = `query Loads($zone: String!, $start: Time!, $end: Time!) {
  viewer { zones(filter: { zoneTag: $zone }) {
    root: ${loads(rootHtml)}
    play: ${loads(playHtml)}
    bestiary: ${loads(bestiaryHtml)}
  } }
}`

function total(rows: unknown): number {
  if (!Array.isArray(rows) || rows.length > 1) throw new TypeError('Expected one website load total')
  if (rows.length === 0) return 0
  const count = rows[0]?.count
  if (!Number.isSafeInteger(count) || count < 0) throw new TypeError('Invalid website load count')
  return count
}

// The zone retains 31 days but allows at most 30 per query.
const day = 86_400_000
export function trafficRanges(start: number, end: number, launch: string) {
  const cutover = Date.parse(launch)
  if (!Number.isFinite(cutover) || !launch.endsWith('Z')) throw new RangeError('Set SWARMOLISH_PLAY_LAUNCHED_AT to the UTC deployment time')
  const ranges = []
  for (let from = start; from < end;) {
    const before = from < cutover
    const to = Math.min(end, from + 30 * day, before ? cutover : end)
    ranges.push({ before, start: timestamp(from), end: timestamp(to) })
    from = to
  }
  return ranges
}

export async function pageLoads(env: TrafficEnv, start: number, end: number): Promise<PageLoads | null> {
  if (start < Date.now() - 31 * day) {
    console.warn('Website loads outside Cloudflare retention', { start, end })
    return null
  }
  try {
    const ranges = trafficRanges(start, end, env.SWARMOLISH_PLAY_LAUNCHED_AT)
    const parts = await Promise.all(ranges.map(async ({ before, ...range }) => {
      const zone = singleZone(await zoneQuery(env.SWARMOLISH_ZONE_ID, env.SWARMOLISH_ZONE_READ_TOKEN, query, range))
      return before ? { game: total(zone.root), landing: 0, bestiary: 0 }
        : { game: total(zone.play), landing: total(zone.root), bestiary: total(zone.bestiary) }
    }))
    return parts.reduce((sum, next) => ({
      game: sum.game + next.game, landing: sum.landing + next.landing, bestiary: sum.bestiary + next.bestiary,
    }), { game: 0, landing: 0, bestiary: 0 })
  } catch (error) {
    const reason = error instanceof RangeError ? error.message : error instanceof Error ? error.name : 'unknown'
    console.warn('Website loads unavailable', { start, end, reason })
    return null
  }
}
