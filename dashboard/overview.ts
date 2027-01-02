const counts = [
  'new_players', 'dau', 'wau', 'mau', 'opened', 'drew', 'captured', 'captured_two',
  'eligible_1', 'retained_1', 'eligible_7', 'retained_7', 'eligible_30', 'retained_30',
] as const
const measures = ['avg_seconds', 'median_seconds', 'sessions_per_player'] as const

export type Summary = Record<typeof counts[number], number> & Record<typeof measures[number], number | null>
type Day = Pick<Summary, 'new_players' | 'dau' | 'avg_seconds'> & { date: string }

export interface ProgressStep {
  id: string
  label: string
  eligible: number
  reached: number
  completed: number
  skipped: number
}

export interface PageLoads {
  game: number
  landing: number
  bestiary: number
}

interface Conversion {
  page: 'landing' | 'bestiary'
  views: number
  clicks: number
  clicked: number
  opened: number
  played: number
}

export interface Overview {
  pageLoads: number | null
  traffic: PageLoads | null
  conversion: Conversion[]
  progression: ProgressStep[]
  from: string
  to: string
  previousFrom: string
  previousTo: string
  current: Summary
  previous: Summary
  daily: Day[]
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid overview')
  return value as Record<string, unknown>
}

function date(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Invalid overview date')
  return value
}

export function count(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error('Invalid player count')
  return value
}

function measure(value: unknown) {
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('Invalid session metric')
  return value
}

function summary(value: unknown): Summary {
  const row = record(value)
  const result = {} as Summary
  for (const key of counts) result[key] = count(row[key])
  for (const key of measures) result[key] = measure(row[key])
  return result
}

function progressStep(value: unknown): ProgressStep {
  const { id, label, eligible, reached, completed, skipped } = record(value)
  if (typeof id !== 'string' || typeof label !== 'string') throw new Error('Invalid progression step')
  const step = { id, label, eligible: count(eligible), reached: count(reached), completed: count(completed), skipped: count(skipped) }
  if (step.completed + step.skipped > step.reached || step.reached > step.eligible) throw new Error('Invalid progression counts')
  return step
}

function conversion(value: unknown): Conversion {
  const { page, views, clicks, clicked, opened, played } = record(value)
  if (page !== 'landing' && page !== 'bestiary') throw new Error('Invalid conversion page')
  const row = { views: count(views), clicks: count(clicks), clicked: count(clicked), opened: count(opened), played: count(played) }
  if (row.clicked > Math.min(row.views, row.clicks) || row.opened > row.clicked || row.played > row.opened) {
    throw new Error('Invalid conversion counts')
  }
  return { page, ...row }
}

export function parseOverview(value: unknown): Overview {
  const data = record(value)
  if (!Array.isArray(data.daily)) throw new Error('Invalid daily series')
  if (!Array.isArray(data.progression) || !data.progression.length) throw new Error('Missing progression')
  if (!Array.isArray(data.conversion) || data.conversion.length !== 2 ||
    data.conversion[0]?.page !== 'landing' || data.conversion[1]?.page !== 'bestiary') throw new Error('Missing website conversion')
  const traffic = data.traffic === null ? null : record(data.traffic)
  return {
    pageLoads: traffic && count(traffic.game),
    traffic: traffic && { landing: count(traffic.landing), bestiary: count(traffic.bestiary), game: count(traffic.game) },
    conversion: data.conversion.map(conversion),
    progression: data.progression.map(progressStep),
    from: date(data.from), to: date(data.to), previousFrom: date(data.previousFrom), previousTo: date(data.previousTo),
    current: summary(data.current), previous: summary(data.previous),
    daily: data.daily.map(value => {
      const row = record(value)
      return { date: date(row.date), new_players: count(row.new_players), dau: count(row.dau), avg_seconds: measure(row.avg_seconds) }
    }),
  }
}
