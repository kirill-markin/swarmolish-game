import acquisition from '../reports/acquisition.sql?raw'
import activation from '../reports/activation.sql?raw'
import attempts from '../reports/attempts.sql?raw'
import audit from '../reports/audit.sql?raw'
import builds from '../reports/builds.sql?raw'
import combat from '../reports/combat.sql?raw'
import delivery from '../reports/delivery.sql?raw'
import dropOff from '../reports/drop-off.sql?raw'
import engagement from '../reports/engagement.sql?raw'
import firstFive from '../reports/first-five.sql?raw'
import gameplay from '../reports/gameplay.sql?raw'
import health from '../reports/health.sql?raw'
import lastState from '../reports/last-state.sql?raw'
import lessons from '../reports/lessons.sql?raw'
import onboarding from '../reports/onboarding.sql?raw'
import retention from '../reports/retention.sql?raw'
import sessions from '../reports/sessions.sql?raw'

const reports = new Map(Object.entries({
  acquisition, activation, attempts, audit, builds, combat, delivery, 'drop-off': dropOff, engagement,
  'first-five': firstFive, gameplay, health, 'last-state': lastState, lessons, onboarding, retention, sessions,
}))

const dayMs = 86_400_000
export const rowLimit = 1000

function utcDate(value: string | null) {
  if (value === null) return null
  const ms = Date.parse(value + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(ms) || ms > Date.now() ||
      new Date(ms).toISOString().slice(0, 10) !== value) {
    throw new RangeError('Use a UTC date YYYY-MM-DD up to today')
  }
  return ms
}

function positive(value: string | null) {
  if (value === null) return 1
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new RangeError('Retention day and page must be positive integers')
  }
  return Number(value)
}

// Filter after identifying the first observation. Keep later events, even across sessions and dates.
function dateFilter(name: string, report: string, bounds: string) {
  switch (name) {
    case 'audit':
      return report.replace('/* dashboard:session */', 'WHERE COALESCE(s.opened_at, s.first_event) ' + bounds)
    case 'drop-off':
      return report.replace('/* dashboard:session */', 'AND opened_at ' + bounds)
    case 'attempts':
      return report.replace('/* dashboard:attempt */', 'AND occurred_at ' + bounds)
    case 'retention':
      return report.replace('/* dashboard:cohort */', 'AND first_day * 86400000 ' + bounds)
    case 'acquisition':
    case 'activation':
    case 'first-five':
    case 'lessons':
    case 'onboarding':
      return `WITH cohort AS (
        SELECT platform, player_id FROM player_openings ${name === 'acquisition' ? 'WHERE imported = 0' : ''}
        GROUP BY platform, player_id HAVING MIN(opened_at) ${bounds}
      ), cohort_openings AS (
        SELECT * FROM player_openings JOIN cohort USING (platform, player_id)
      ) SELECT * FROM (\n${report.replaceAll('player_openings', 'cohort_openings')}\n)`
    default:
      return `WITH selected AS (
        SELECT platform, player_id, session_id FROM player_events
        GROUP BY platform, player_id, session_id
        HAVING COALESCE(MIN(occurred_at) FILTER (WHERE event_type = 'game_opened'), MIN(occurred_at)) ${bounds}
      ), selected_events AS (
        SELECT e.* FROM player_events e JOIN selected USING (platform, player_id, session_id)
      ) SELECT * FROM (\n${report.replaceAll('player_events', 'selected_events')}\n)`
  }
}

const qa = `WITH player_events AS (
  SELECT e.* FROM events e JOIN test_sessions USING (platform, player_id, session_id)
), player_openings AS (
  SELECT o.* FROM openings o JOIN test_sessions USING (platform, player_id, session_id)
)`

export function reportQuery(name: string, filters: URLSearchParams) {
  const source = reports.get(name)
  if (!source) throw new RangeError('Unknown analytics report')
  const allowed = new Set(['to'])
  if (name !== 'engagement') allowed.add('from')
  if (name !== 'audit') allowed.add('audience')
  if (name === 'retention') {
    allowed.add('day')
    allowed.add('page')
  }
  for (const key of filters.keys()) {
    if (!allowed.delete(key)) throw new RangeError('Unsupported or duplicate report filter')
  }
  const audience = filters.get('audience') ?? 'players'
  if (audience !== 'players' && audience !== 'qa') throw new RangeError('Choose players or qa')

  const params: (number | string)[] = []
  if (name === 'retention') {
    const offset = (positive(filters.get('page')) - 1) * rowLimit
    if (!Number.isSafeInteger(offset)) throw new RangeError('Retention page is too large')
    params.push(positive(filters.get('day')), rowLimit + 1, offset)
  }
  const from = utcDate(filters.get('from'))
  const to = utcDate(filters.get('to'))
  if (from !== null && to !== null && from > to) throw new RangeError('The start date must precede or equal the end date')

  let sql = source.trim().replace(/;$/, '')
  if (name === 'engagement') {
    if (to !== null && to + dayMs <= Date.now()) {
      params.push(new Date(to + dayMs - 1).toISOString())
      sql = sql.replaceAll("'now'", '?1')
    }
  } else if (from !== null || to !== null) {
    const start = params.length + 1
    params.push(from ?? Number.MIN_SAFE_INTEGER, to === null ? Number.MAX_SAFE_INTEGER : to + dayMs - 1)
    sql = dateFilter(name, sql, `BETWEEN CAST(?${start} AS INTEGER) AND CAST(?${start + 1} AS INTEGER)`)
  }
  const scope = audience === 'qa' ? qa + '\n' : ''
  return { sql: `${scope}SELECT * FROM (\n${sql}\n) LIMIT ${rowLimit + 1}`, params }
}
