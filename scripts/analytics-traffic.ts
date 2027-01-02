import { bestiaryHtml, get, playHtml, rootHtml, singleZone, site, timestamp, windowFilter, zoneQuery } from './analytics-zone.ts'

const dayMs = 86_400_000

export function trafficWindow(args: string[], now: number) {
  const [day] = args
  const start = day === undefined ? now - dayMs : Date.parse(day + 'T00:00:00Z')
  if (args.length > 1 || !Number.isFinite(start) || start >= now ||
      (day !== undefined && timestamp(start).slice(0, 10) !== day)) {
    throw new RangeError('Provide one UTC date YYYY-MM-DD up to today or omit it for the last 24 hours')
  }
  return { start: timestamp(start), end: timestamp(Math.min(start + dayMs, now)) }
}

const statuses = (filter: string) => `httpRequestsAdaptiveGroups(limit: 1000, filter: { ${filter} }) {
  count sum { edgeResponseBytes } dimensions { edgeResponseStatus }
}`

const query = `query Traffic($zone: String!, $start: Time!, $end: Time!) {
  viewer { zones(filter: { zoneTag: $zone }) {
    website: ${statuses(site)}
    rootHtml: ${statuses(rootHtml)}
    playHtml: ${statuses(playHtml)}
    bestiaryHtml: ${statuses(bestiaryHtml)}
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
  const zone = singleZone(data)
  const origin = zone?.origin
  const ms = Array.isArray(origin) && origin[0]?.avg?.originResponseDurationMs
  if (!Array.isArray(origin) || origin.length > 1 || (origin.length &&
      (!Number.isSafeInteger(origin[0]?.count) || origin[0].count <= 0 || !Number.isFinite(ms) || ms <= 0))) {
    throw new Error('Invalid Cloudflare origin timing')
  }
  return {
    website: totals(zone.website), rootHtml: totals(zone.rootHtml), playHtml: totals(zone.playHtml),
    bestiaryHtml: totals(zone.bestiaryHtml), config: totals(zone.config),
    assets: totals(zone.assets), cdn: totals(zone.cdn),
    origin: { timedRequests: origin[0]?.count ?? 0, averageMs: ms ?? null },
  }
}

if (import.meta.main) {
  const range = trafficWindow(process.argv.slice(2), Date.now())
  const zone = process.env.SWARMOLISH_ZONE_ID
  const token = process.env.SWARMOLISH_ZONE_READ_TOKEN
  const data = await zoneQuery(zone, token, query, range)
  console.log(JSON.stringify({ ...range, ...trafficReport(data) }, null, 2))
}
