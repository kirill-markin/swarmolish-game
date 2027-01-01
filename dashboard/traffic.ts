import { rootHtml, singleZone, timestamp, zoneQuery } from '../scripts/analytics-zone.ts'

export interface TrafficEnv {
  SWARMOLISH_ZONE_ID: string
  SWARMOLISH_ZONE_READ_TOKEN: string
}

const query = `query Loads($zone: String!, $start: Time!, $end: Time!) {
  viewer { zones(filter: { zoneTag: $zone }) {
    loads: httpRequestsAdaptiveGroups(limit: 1, filter: { ${rootHtml} }) { count }
  } }
}`

async function loadCount(env: TrafficEnv, start: number, end: number): Promise<number> {
  const range = { start: timestamp(start), end: timestamp(end) }
  const { loads } = singleZone(await zoneQuery(env.SWARMOLISH_ZONE_ID, env.SWARMOLISH_ZONE_READ_TOKEN, query, range))
  if (!Array.isArray(loads) || loads.length > 1) throw new TypeError('Expected one website load total')
  if (loads.length === 0) return 0
  const count = loads[0]?.count
  if (!Number.isSafeInteger(count) || count < 0) throw new TypeError('Invalid website load count')
  return count
}

// The zone retains 31 days but allows at most 30 per query.
const day = 86_400_000
export async function pageLoads(env: TrafficEnv, start: number, end: number): Promise<number | null> {
  if (start < Date.now() - 31 * day) {
    console.warn('Website loads outside Cloudflare retention', { start, end })
    return null
  }
  try {
    const split = start + 30 * day
    if (end <= split) return await loadCount(env, start, end)
    const [first, last] = await Promise.all([loadCount(env, start, split), loadCount(env, split, end)])
    return first + last
  } catch (error) {
    console.warn('Website loads unavailable', { start, end, reason: error instanceof Error ? error.name : 'unknown' })
    return null
  }
}
