import { analyticsPlatform, website } from '../src/platforms.ts'
import { warnIfNearlyFull } from './analytics-storage.ts'
import { parseBatch, type AnalyticsEvent } from '../src/analytics-schema.ts'

type Statement = {
  bind(...values: (string | number)[]): Statement
  first(column: string): Promise<number | null>
  run(): Promise<{ meta: { changes: number, size_after: number } }>
}

export type AnalyticsEnv = {
  ANALYTICS?: { prepare(sql: string): Statement }
  ANALYTICS_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> }
}

const batchBytes = 32 * 1024
const eventBytes = 2048
const day = 86_400_000
const encoder = new TextEncoder()

// One statement keeps retries atomic and avoids D1's bound parameter limit.
export const insertEvents = `
  INSERT INTO events (received_at, event_id, schema_version, occurred_at, player_id, session_id,
                      campaign_id, platform, game_version, device, source, event_type, properties, collection_mode,
                      is_test, event_seq, is_debug)
  SELECT ?, value ->> 'event_id', value ->> 'schema_version', value ->> 'occurred_at',
         value ->> 'player_id', value ->> 'session_id', value ->> 'campaign_id', value ->> 'platform',
         value ->> 'game_version', value ->> 'device', value ->> 'source', value ->> 'event_type', value -> 'properties',
         COALESCE(value ->> 'collection_mode', 'unknown'), COALESCE(value ->> 'is_test', 0), value ->> 'event_seq',
         COALESCE(value ->> 'is_debug', 0)
  FROM json_each(?) WHERE true ON CONFLICT(event_id) DO NOTHING`

export const deleteExpired = `
  DELETE FROM events WHERE rowid IN (
    SELECT rowid FROM events WHERE schema_version = 1 AND received_at < ? ORDER BY received_at LIMIT 1000
  )`

export async function expireAnalytics(env: AnalyticsEnv): Promise<void> {
  const db = env.ANALYTICS
  if (!db) return
  const cutoff = (Math.floor(Date.now() / day) - 90) * day
  for (let i = 0; i < 16; i++) {
    const { meta } = await db.prepare(deleteExpired).bind(cutoff).run()
    if (i === 0) warnIfNearlyFull(meta.size_after)
    if (!meta.changes) return
  }
}

async function readEvents(request: Request): Promise<AnalyticsEvent[] | undefined> {
  const reader = request.body?.getReader()
  if (!reader) throw new Error('Empty batch')
  const bytes = new Uint8Array(batchBytes)
  let length = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    if (value.length > bytes.length - length) {
      await reader.cancel()
      return
    }
    bytes.set(value, length)
    length += value.length
  }
  return parseBatch(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length))))
}

type EdgeLocation = { country?: string | null, regionCode?: string | null }
type EdgeRequest = Request & { cf?: EdgeLocation }

const optInCountries = new Set([
  // EEA, including Åland and French overseas regions with separate country codes.
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  'IS', 'LI', 'NO', 'AX', 'GF', 'GP', 'MF', 'MQ', 'RE', 'YT',
  // Other French territories covered by the same tracking rules.
  'BL', 'NC', 'PF', 'PM', 'TF', 'WF',
  'GB', 'GI', 'MK', 'RS', 'TR', 'CN', 'VN',
])
const canadaOutsideQuebec = new Set(['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'SK', 'YT'])

function requiresConsent(location: EdgeLocation | undefined): boolean {
  const country = location?.country
  if (!country || !/^[A-Z]{2}$/.test(country) || country === 'XX' || country === 'ZZ') return true
  if (country === 'CA') return !canadaOutsideQuebec.has(location?.regionCode ?? '')
  return optInCountries.has(country)
}

export async function analytics(request: EdgeRequest, env: AnalyticsEnv): Promise<Response> {
  const url = new URL(request.url)
  const config = url.pathname === '/analytics/config'
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' })
  const status = (code: number) => new Response(null, { status: code, headers })
  const origin = request.headers.get('Origin') ?? (config && request.method === 'GET' ? website : '')
  const platform = analyticsPlatform(origin)
  if (url.origin !== website || !platform) return status(403)
  headers.set('Access-Control-Allow-Origin', origin)
  const method = config ? 'GET' : 'POST'
  if (request.method === 'OPTIONS') {
    headers.set('Access-Control-Allow-Methods', method)
    headers.set('Access-Control-Allow-Headers', 'Content-Type')
    headers.set('Access-Control-Max-Age', '600')
    return status(204)
  }
  if (request.method !== method) {
    headers.set('Allow', method + ', OPTIONS')
    return status(405)
  }

  const { ANALYTICS: db, ANALYTICS_LIMIT: limiter } = env
  if (!db || !limiter || request.headers.get('Sec-GPC') === '1') {
    return config ? Response.json({ enabled: false, requireConsent: true }, { headers }) : status(403)
  }
  const ip = request.headers.get('CF-Connecting-IP')
  if (!ip) return status(403)
  try {
    if (!(await limiter.limit({ key: ip })).success) return status(429)
    if (config) {
      const enabled = await db.prepare('SELECT enabled FROM analytics_control WHERE id = 1').first('enabled')
      const requireConsent = requiresConsent(request.cf)
      return Response.json({ enabled: enabled === 1, requireConsent }, { headers })
    }
    if (!/^(application\/json|text\/plain)(;|$)/i.test(request.headers.get('Content-Type') ?? '')) return status(415)
    if (Number(request.headers.get('Content-Length')) > batchBytes) return status(413)
    let events: AnalyticsEvent[] | undefined
    try {
      events = await readEvents(request)
    } catch {
      return status(400)
    }
    if (!events) return status(413)
    if (events.some(event => event.platform !== platform)) return status(403)
    if (events.some(event => encoder.encode(JSON.stringify(event)).length > eventBytes)) return status(413)
    await db.prepare(insertEvents).bind(Date.now(), JSON.stringify(events)).run()
    return status(204)
  } catch (error) {
    if (error instanceof Error && error.message.includes('analytics_disabled')) return status(403)
    if (error instanceof Error && error.message.includes('analytics_quota')) return status(429)
    console.error('Analytics collection failed', { path: url.pathname, error: error instanceof Error ? error.name : 'unknown' })
    return status(503)
  }
}
