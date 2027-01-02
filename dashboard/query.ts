import { parseOverview, type PageLoads } from './overview.ts'
import { progression } from './progression.ts'

const day = 86_400_000
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const qa = `WITH player_events AS (
  SELECT e.* FROM events e JOIN test_sessions USING (platform, player_id, session_id)
), player_openings AS (
  SELECT o.* FROM openings o JOIN test_sessions USING (platform, player_id, session_id)
)`

function midnight(value: string) {
  const ms = Date.parse(value + 'T00:00:00Z')
  if (!Number.isFinite(ms) || ms < 0 || iso(ms) !== value) throw new RangeError('Use a valid UTC date (YYYY-MM-DD).')
  return ms
}

export function overviewQuery(sql: string, filters: URLSearchParams, now: number) {
  const allowed = new Set(['from', 'to', 'audience'])
  for (const key of filters.keys()) {
    if (!allowed.delete(key)) throw new RangeError('Unsupported or duplicate report filter.')
  }
  const audience = filters.get('audience') ?? 'players'
  if (audience !== 'players' && audience !== 'qa') throw new RangeError('Choose Players or QA.')
  const last = midnight(filters.get('to') ?? iso(now))
  const start = midnight(filters.get('from') ?? iso(last - 6 * day))
  const end = last + day
  if (last > now || start > last || end - start > 366 * day) {
    throw new RangeError('Select 1–366 days ending no later than today (UTC).')
  }
  const query = audience === 'players' ? sql : `${qa} SELECT * FROM (\n${sql.trim().replace(/;$/, '')}\n)`
  return { sql: query, params: [start, end, now] }
}

type Row = Record<string, string | number | null>

export function overviewResult([start, end]: number[], rows: Row[], progress: Row[], traffic: PageLoads | null, conversion: Row[]) {
  const [current, previous, ...daily] = rows
  if (current?.period !== 'current' || previous?.period !== 'previous' ||
      daily.length !== (end - start) / day ||
      daily.some((row, i) => row.period !== 'daily' || row.date !== iso(start + i * day))) {
    throw new Error('Unexpected overview periods')
  }
  return parseOverview({
    from: iso(start), to: iso(end - day), previousFrom: iso(start - (end - start)), previousTo: iso(start - day),
    current, previous, daily, traffic, conversion, progression: progression(progress),
  })
}
