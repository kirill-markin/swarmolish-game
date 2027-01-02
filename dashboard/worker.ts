import { authorized, keys, type Access } from './access.ts'
import { readD1 } from '../scripts/analytics-d1.ts'
import { overviewQuery, overviewResult } from './query.ts'
import overview from './overview.sql?raw'
import conversion from './conversion.sql?raw'
import progression from './progression.sql?raw'
import { paths } from './progression.ts'
import { pageLoads, type TrafficEnv } from './traffic.ts'
import errors from './errors.sql?raw'
import errorDetail from './error-detail.sql?raw'
import { review, type ReviewService } from './feedback.ts'
import { feedbackStatus } from '../worker/feedback-status.ts'
import inbox from './feedback.sql?raw'
import graphicsQuery from './graphics.sql?raw'
import { editRequest, filterIssues, save, statuses, type StatusDatabase } from './issues.ts'
import { detail, group, graphics, feedback, pageSize, reportId } from './reports.ts'
import { resolveFrames, type MapBucket } from './source-maps.ts'
import config from '../wrangler.jsonc?raw'

const databaseId: string = JSON.parse(config).d1_databases.find(
  (db: { binding: string }) => db.binding === 'ANALYTICS',
).database_id

interface Env extends Access, TrafficEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  MAPS: MapBucket
  STATUS: StatusDatabase
  FEEDBACK_REVIEW: ReviewService
  CLOUDFLARE_ACCOUNT_ID: string
  SWARMOLISH_D1_READ_TOKEN: string
}

function take(filters: URLSearchParams, name: string) {
  const values = filters.getAll(name)
  if (values.length > 1) throw new RangeError('Duplicate report filter.')
  filters.delete(name)
  return values[0]
}

async function serve(request: Request, env: Env) {
  if (!await authorized(request, env, keys)) return new Response('Forbidden', { status: 403 })
  const { pathname, searchParams } = new URL(request.url)
  const method = pathname === '/api/error-status' || pathname === '/api/feedback-status' ? 'POST' : 'GET'
  if (request.method !== method) return new Response(null, { status: 405, headers: { Allow: method } })
  if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request)

  try {
    if (pathname === '/api/feedback-status') return await review(request, env.FEEDBACK_REVIEW)
    const now = Date.now()
    const read = (sql: string, params: (number | string)[]) =>
      readD1(env.CLOUDFLARE_ACCOUNT_ID, databaseId, env.SWARMOLISH_D1_READ_TOKEN, JSON.stringify({ sql, params }))
    const audience = searchParams.get('audience') ?? 'players'
    if (pathname === '/api/error-status') {
      const edit = await editRequest(request)
      if (searchParams.size !== 1 || !searchParams.has('audience')) throw new RangeError('Choose an audience.')
      const query = overviewQuery(errors, searchParams, now)
      const [row] = await read(query.sql, [0, now + 1, now, 1, 0, edit.id])
      if (!row) return Response.json({ error: 'Error no longer matches this audience.' }, { status: 404 })
      if (!await save(env.STATUS, env.MAPS, audience, group(row), edit)) {
        return Response.json({ error: 'Status changed. Refresh and try again.' }, { status: 409 })
      }
      return Response.json({ ok: true })
    }
    if (pathname === '/api/screenshot') {
      const id = reportId(take(searchParams, 'id'))
      if (searchParams.size) throw new RangeError('Unsupported screenshot filter.')
      const [row] = await read('SELECT screenshot FROM feedback WHERE id = ?', [id])
      if (!row?.screenshot) return new Response(null, { status: 404 })
      const prefix = 'data:image/jpeg;base64,'
      if (typeof row.screenshot !== 'string' || !row.screenshot.startsWith(prefix)) throw new Error('Invalid screenshot')
      const bytes = Uint8Array.from(atob(row.screenshot.slice(prefix.length)), c => c.charCodeAt(0))
      return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg' } })
    }
    if (pathname === '/api/feedback' || pathname === '/api/errors') {
      const page = take(searchParams, 'page') ?? '0'
      if (!/^\d{1,6}$/.test(page)) throw new RangeError('Invalid page number.')
      const messages = pathname === '/api/feedback'
      if (messages && searchParams.has('audience')) throw new RangeError('Feedback has no player tracking.')
      if (messages) {
        const status = feedbackStatus(take(searchParams, 'status') ?? 'open')
        const query = overviewQuery(inbox, searchParams, now)
        const rows = await read(query.sql, [...query.params, status, pageSize + 1, Number(page) * pageSize])
        return Response.json(rows.map(feedback))
      }
      const filter = take(searchParams, 'status') ?? 'open'
      const query = overviewQuery(errors, searchParams, now)
      const summary = overviewQuery(graphicsQuery, searchParams, now)
      const groups: ReturnType<typeof group>[] = []
      for (;;) {
        const rows = await read(query.sql, [...query.params, 500, groups.length, ''])
        groups.push(...rows.map(group))
        if (rows.length < 500) break
      }
      const [items, outcomes] = await Promise.all([
        statuses(env.STATUS, env.MAPS, audience, groups), read(summary.sql, summary.params),
      ])
      return Response.json({ ...filterIssues(items, filter, Number(page)), graphics: outcomes.map(graphics) })
    }
    if (pathname === '/api/error') {
      const id = reportId(take(searchParams, 'id'))
      const query = overviewQuery(errorDetail, searchParams, now)
      const [row] = await read(query.sql, [...query.params, id])
      if (!row) return Response.json({ error: 'Error no longer matches these filters.' }, { status: 404 })
      const report = detail({ ...row, frames: JSON.parse(String(row.frames)), actions: JSON.parse(String(row.actions)) })
      report.actions.reverse()
      const sources = await resolveFrames(env, report.build, report.frames)
      return Response.json({ ...report, sources })
    }
    if (pathname !== '/api/overview') return new Response(null, { status: 404 })
    const query = overviewQuery(overview, searchParams, now)
    const funnel = overviewQuery(progression, searchParams, now)
    const website = overviewQuery(conversion, searchParams, now)
    const [start, end] = query.params
    const [rows, progress, loads, visits] = await Promise.all([
      read(query.sql, query.params),
      read(funnel.sql, [...funnel.params, JSON.stringify(paths)]),
      pageLoads(env, start, Math.min(end, now)),
      read(website.sql, website.params),
    ])
    return Response.json(overviewResult(query.params, rows, progress, loads, visits))
  } catch (error) {
    if (error instanceof RangeError) return Response.json({ error: error.message }, { status: 400 })
    console.error('Dashboard unavailable', { reason: error instanceof Error ? error.name : 'unknown' })
    if (pathname === '/api/feedback-status') {
      return Response.json({ error: 'Could not confirm feedback status. Refresh and retry.' }, { status: 502 })
    }
    return Response.json({ error: 'Could not load the report from Cloudflare. Check the date range and retry.' }, { status: 502 })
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
