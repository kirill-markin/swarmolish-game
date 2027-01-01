import { count } from './overview.ts'
import { isFrame } from '../src/analytics-schema.ts'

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

export function reportId(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value)) {
    throw new RangeError('Invalid report ID.')
  }
  return value
}

export function failure(value: unknown) {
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
    id: reportId(r.id), category: text(r.category), created_at: count(r.created_at), build: text(r.build),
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
