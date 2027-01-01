import { analyticsRequest } from '../scripts/analytics-request.ts'

const dayMs = 86_400_000
const timestamp = (ms: number) => new Date(ms).toISOString().slice(0, 19) + 'Z'

export function trafficWindow(args: string[], now: number) {
  const [day] = args
  const start = day === undefined ? now - dayMs : Date.parse(day + 'T00:00:00Z')
  if (args.length > 1 || !Number.isFinite(start) || start >= now ||
      (day !== undefined && timestamp(start).slice(0, 10) !== day)) {
    throw new RangeError('Provide one UTC date YYYY-MM-DD up to today or omit it for the last 24 hours')
  }
  return { start: timestamp(start), end: timestamp(Math.min(start + dayMs, now)) }
}

const windowFilter = 'datetime_geq: $start, datetime_lt: $end, requestSource: "eyeball"'
const site = `${windowFilter}, clientRequestHttpHost: "swarmolish.com"`
const get = `${site}, clientRequestHttpMethodName: "GET"`
const statuses = (filter: string) => `httpRequestsAdaptiveGroups(limit: 1000, filter: { ${filter} }) {
  count sum { edgeResponseBytes } dimensions { edgeResponseStatus }
}`

const query = `query Traffic($zone: String!, $start: Time!, $end: Time!) {
  viewer { zones(filter: { zoneTag: $zone }) {
    website: ${statuses(site)}
    rootHtml: ${statuses(`${get}, clientRequestPath: "/", edgeResponseContentTypeName: "html", edgeResponseStatus: 200`)}
    config: ${statuses(`${get}, clientRequestPath: "/analytics/config"`)}
    assets: ${statuses(`${get}, clientRequestPath_like: "/assets/%"`)}
    cdn: ${statuses(`${windowFilter}, clientRequestHttpHost: "assets.swarmolish.com", clientRequestHttpMethodName: "GET"`)}
    origin: httpRequestsAdaptiveGroups(limit: 1, filter: { ${site}, originResponseDurationMs_gt: 0 }) {
      count avg { originResponseDurationMs }
    }
  } }
}`

function totals(rows: unknown) {
  if (!Array.isArray(rows) || rows.length >= 1000) throw new Error('Missing or truncated HTTP status groups')
  const byStatus: Record<number, number> = {}
  let requests = 0
  let responseBytes = 0
  for (const row of rows) {
    const status = row?.dimensions?.edgeResponseStatus
    const bytes = row?.sum?.edgeResponseBytes
    if (!Number.isInteger(status) || status < 0 || status > 999 || Object.hasOwn(byStatus, status) ||
        !Number.isSafeInteger(row?.count) || row.count < 0 || !Number.isSafeInteger(bytes) || bytes < 0) {
      throw new Error('Invalid Cloudflare HTTP status group')
    }
    byStatus[status] = row.count
    requests += row.count
    responseBytes += bytes
  }
  return { requests, responseBytes, byStatus }
}

export function trafficReport(data: unknown) {
  if (!data || typeof data !== 'object' || !('viewer' in data) || !data.viewer ||
      typeof data.viewer !== 'object' || !('zones' in data.viewer) ||
      !Array.isArray(data.viewer.zones) || data.viewer.zones.length !== 1) {
    throw new Error('Expected one Cloudflare zone. Check SWARMOLISH_ZONE_ID and Analytics Read access.')
  }
  const [zone] = data.viewer.zones
  const origin = zone?.origin
  const ms = origin?.[0]?.avg?.originResponseDurationMs
  if (!Array.isArray(origin) || origin.length > 1 || (origin.length &&
      (!Number.isSafeInteger(origin[0]?.count) || origin[0].count <= 0 || !Number.isFinite(ms) || ms <= 0))) {
    throw new Error('Invalid Cloudflare origin timing')
  }
  return {
    website: totals(zone.website), rootHtml: totals(zone.rootHtml), config: totals(zone.config),
    assets: totals(zone.assets), cdn: totals(zone.cdn),
    origin: { timedRequests: origin[0]?.count ?? 0, averageMs: ms ?? null },
  }
}

interface TrafficEnv {
  SWARMOLISH_ZONE_ID: string | undefined
  SWARMOLISH_ZONE_READ_TOKEN: string | undefined
}

export async function readTraffic(params: URLSearchParams, env: TrafficEnv) {
  const dates = params.getAll('date')
  if (params.size !== dates.length) throw new RangeError('Only date is supported for HTTP traffic')
  const range = trafficWindow(dates, Date.now())
  const zone = env.SWARMOLISH_ZONE_ID
  const token = env.SWARMOLISH_ZONE_READ_TOKEN
  if (!zone || !/^[a-f0-9]{32}$/i.test(zone)) throw new Error('Set SWARMOLISH_ZONE_ID')
  if (!token) throw new Error('Set SWARMOLISH_ZONE_READ_TOKEN with only zone Analytics Read access')
  const body = JSON.stringify({ query, variables: { zone, ...range } })
  const result = await analyticsRequest('GraphQL', 'https://api.cloudflare.com/client/v4/graphql', token, body)
  if (result?.errors?.length) throw new Error('Cloudflare traffic query failed: ' + result.errors[0].message)
  return { ...range, ...trafficReport(result?.data) }
}
