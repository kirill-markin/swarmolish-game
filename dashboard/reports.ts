import { count } from './overview.ts'
import { isFrame } from '../src/analytics-schema.ts'
import { feedbackStatus } from '../worker/feedback-status.ts'

export const pageSize = 25

function row(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid report row')
  return value as Record<string, unknown>
}

function text(value: unknown) {
  if (typeof value !== 'string') throw new Error('Invalid report field')
  return value
}
const optional = (value: unknown) => value === null ? null : text(value)

export async function statusRequest(request: Request) {
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type') !== 'application/json') throw new RangeError('Use the dashboard to change status.')
  const body = await request.json().catch(() => { throw new RangeError('Invalid status request.') })
  if (!body || typeof body !== 'object' || !('id' in body) || !('status' in body)) throw new RangeError('Missing report ID or status.')
  return body
}

export function reportId(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value)) {
    throw new RangeError('Invalid report ID.')
  }
  return value
}

export function group(value: unknown) {
  const r = row(value)
  return {
    id: reportId(r.id), build: text(r.build), kind: text(r.kind), exception: optional(r.exception),
    stage: optional(r.stage), file: optional(r.file), line: r.line === null ? null : count(r.line),
    col: r.col === null ? null : count(r.col), occurrences: count(r.occurrences), players: count(r.players),
    sessions: count(r.sessions), latest: count(r.latest),
  }
}

export function feedback(value: unknown) {
  const r = row(value)
  if (r.attached !== 0 && r.attached !== 1) throw new Error('Invalid screenshot status')
  return {
    id: reportId(r.id), status: feedbackStatus(r.status), category: text(r.category), created_at: count(r.created_at), build: text(r.build),
    device: text(r.device), message: text(r.message), email: text(r.email), attached: r.attached,
  }
}

function frame(value: unknown) {
  if (!isFrame(value)) throw new Error('Invalid stack frame')
  return value
}

export function list<T>(values: unknown, parse: (value: unknown) => T) {
  if (!Array.isArray(values)) throw new Error('Invalid report list')
  return values.map(parse)
}

export function detail(value: unknown) {
  const r = row(value)
  const frames = list(r.frames, frame)
  if (frames.length > 5) throw new Error('Too many frames')
  return {
    build: text(r.build), platform: text(r.platform), device: text(r.device),
    browser: optional(r.browser), os: optional(r.os), last_action: optional(r.last_action),
    frames, actions: list(r.actions, text),
  }
}

export function resolvedDetail(value: unknown) {
  const report = detail(value)
  const sources = list(row(value).sources, optional)
  if (sources.length !== report.frames.length) throw new Error('Unexpected source count')
  return { ...report, sources }
}

export function decision(value: unknown) {
  const r = row(value)
  const status = r.status
  if (status !== 'open' && status !== 'resolved' && status !== 'ignored') throw new RangeError('Invalid error status.')
  if (typeof r.note !== 'string' || r.note.length > 500) throw new RangeError('Use up to 500 characters for the note.')
  if (typeof r.revision !== 'number' || !Number.isSafeInteger(r.revision) || r.revision < 0) throw new RangeError('Invalid revision.')
  return { status, note: r.note.trim(), revision: r.revision } as const
}

export function failure(value: unknown) {
  const r = row(value)
  const regression = r.status === 'regression'
  const state = decision(regression ? { ...r, status: 'resolved' } : r)
  return {
    ...group(r), ...state, status: regression ? 'regression' as const : state.status,
    changed: r.changed === null ? null : count(r.changed), closedBuild: optional(r.closedBuild),
  }
}

export function graphics(value: unknown) {
  const r = row(value)
  const code = r.code
  if (code !== 'webgl2' && code !== 'canvas2d') throw new Error('Invalid graphics failure')
  return { code, failed: count(r.failed), retry_failed: count(r.retry_failed), recovered: count(r.recovered) } as const
}

export function errorReport(value: unknown) {
  const r = row(value)
  const c = row(r.counts)
  return {
    items: list(r.items, failure), graphics: list(r.graphics, graphics),
    counts: { open: count(c.open), resolved: count(c.resolved), ignored: count(c.ignored), all: count(c.all) },
  }
}
