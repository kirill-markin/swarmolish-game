import { authorized, keys, type Access } from './access.ts'
import { readD1 } from '../scripts/analytics-d1.ts'
import { overviewQuery, overviewResult } from './query.ts'
import overview from './overview.sql?raw'
import progression from './progression.sql?raw'
import { paths } from './progression.ts'
import { pageLoads, type TrafficEnv } from './traffic.ts'
import config from '../wrangler.jsonc?raw'

const databaseId: string = JSON.parse(config).d1_databases.find(
  (db: { binding: string }) => db.binding === 'ANALYTICS',
).database_id

interface Env extends Access, TrafficEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  CLOUDFLARE_ACCOUNT_ID: string
  SWARMOLISH_D1_READ_TOKEN: string
}

async function serve(request: Request, env: Env) {
  if (!await authorized(request, env, keys)) return new Response('Forbidden', { status: 403 })
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } })
  const { pathname, searchParams } = new URL(request.url)
  if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request)

  if (pathname !== '/api/overview') return new Response(null, { status: 404 })
  try {
    const now = Date.now()
    const query = overviewQuery(overview, searchParams, now)
    const funnel = overviewQuery(progression, searchParams, now)
    const [start, end] = query.params
    const read = (sql: string, params: (number | string)[]) =>
      readD1(env.CLOUDFLARE_ACCOUNT_ID, databaseId, env.SWARMOLISH_D1_READ_TOKEN, JSON.stringify({ sql, params }))
    const [rows, progress, loads] = await Promise.all([
      read(query.sql, query.params),
      read(funnel.sql, [...funnel.params, JSON.stringify(paths)]),
      pageLoads(env, start, Math.min(end, now)),
    ])
    return Response.json(overviewResult(query.params, rows, progress, loads))
  } catch (error) {
    if (error instanceof RangeError) return Response.json({ error: error.message }, { status: 400 })
    console.error('Overview unavailable', { reason: error instanceof Error ? error.name : 'unknown' })
    return Response.json({ error: 'Could not load the overview from Cloudflare. Check the date range and retry.' }, { status: 502 })
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const response = await serve(request, env)
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', 'private, no-store')
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set('Referrer-Policy', 'no-referrer')
    headers.set('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'")
    return new Response(response.body, { status: response.status, headers })
  },
}
