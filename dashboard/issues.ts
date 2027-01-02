import { decision, group, pageSize, reportId } from './reports.ts'
import { sourceMap, type MapBucket } from './source-maps.ts'

type Group = ReturnType<typeof group>
type Change = ReturnType<typeof decision>
type Saved = Change & { issue: string, changed: number, closedBuild: string | null }
type Location = ReturnType<NonNullable<Awaited<ReturnType<typeof sourceMap>>>>

export interface StatusDatabase {
  prepare(sql: string): {
    bind(...params: (number | string | null)[]): {
      all<T>(): Promise<{ results: T[] }>
      run(): Promise<{ meta: { changes: number } }>
    }
  }
}

export const latestDecisions = `SELECT issue, status, note, changed, build AS closedBuild, revision
  FROM decisions d WHERE audience = ?1 AND revision = (
    SELECT MAX(revision) FROM decisions WHERE audience = ?1 AND issue = d.issue
  )`

export const saveDecision = `INSERT INTO decisions (audience, issue, revision, status, note, changed, build)
  SELECT ?1, ?2, ?3 + 1, ?4, ?5, ?6, ?7
  WHERE ?3 = COALESCE((SELECT MAX(revision) FROM decisions WHERE audience = ?1 AND issue = ?2), 0)`

export function issueKey(g: Group, source: Location) {
  return JSON.stringify([g.kind, g.exception, g.stage, source?.key ?? [g.build, g.file, g.line, g.col]])
}

export function classify(g: Group, source: Location, decisions: Map<string, Saved>) {
  const saved = decisions.get(issueKey(g, source))
  if (!saved) return { ...g, status: 'open' as const, note: '', changed: null, closedBuild: null, revision: 0 }
  const { status, note, changed, closedBuild, revision } = saved
  const regression = status === 'resolved' && g.build !== closedBuild && source && source.published > changed
  return { ...g, status: regression ? 'regression' as const : status, note, changed, closedBuild, revision }
}

export function filterIssues(items: ReturnType<typeof classify>[], filter: string, page: number) {
  if (!['all', 'open', 'ignored', 'resolved'].includes(filter)) throw new RangeError('Invalid error filter.')
  const counts = { open: 0, resolved: 0, ignored: 0, all: items.length }
  const matches = items.filter(item => {
    const status = item.status === 'regression' ? 'open' : item.status
    counts[status]++
    return filter === 'all' || filter === status
  })
  const start = page * pageSize
  return { counts, items: matches.slice(start, start + pageSize + 1) }
}

export async function statuses(db: StatusDatabase, maps: MapBucket, audience: string, groups: Group[]) {
  const { results } = await db.prepare(latestDecisions).bind(audience).all<Saved>()
  const decisions = new Map(results.map(row => [row.issue, row]))
  const items = groups.map(g => classify(g, null, decisions))
  if (!decisions.size) return items

  // Decode one map at a time, even when a report spans many releases.
  const mapped = new Set(results.flatMap(({ issue }) => {
    const [kind, exception, stage, source] = JSON.parse(issue)
    return typeof source === 'string' ? [JSON.stringify([kind, exception, stage])] : []
  }))
  const files = new Map<string, number[]>()
  for (const [i, g] of groups.entries()) {
    if (!g.file || !mapped.has(JSON.stringify([g.kind, g.exception, g.stage]))) continue
    const name = g.build + '/' + g.file
    const indexes = files.get(name)
    if (indexes) indexes.push(i)
    else files.set(name, [i])
  }
  for (const indexes of files.values()) {
    const { build, file } = groups[indexes[0]]
    if (!file) continue
    const lookup = await sourceMap(maps, build, file)
    if (!lookup) continue
    for (const i of indexes) {
      const g = groups[i]
      if (g.line && g.col) items[i] = classify(g, lookup({ file, line: g.line, column: g.col }), decisions)
    }
  }
  return items
}

export async function editRequest(request: Request) {
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type') !== 'application/json') throw new RangeError('Use the dashboard to edit errors.')
  const body = await request.json().catch(() => { throw new RangeError('Invalid status request.') })
  if (!body || typeof body !== 'object' || !('id' in body)) throw new RangeError('Missing report ID.')
  return { id: reportId(body.id), ...decision(body) }
}

export async function liveBuild() {
  const response = await fetch('https://swarmolish.com/release.json?analytics=off', { redirect: 'error' })
  if (!response.ok) throw new Error('Cannot read release (' + response.status + ')')
  const build: unknown = await response.json()
  if (typeof build !== 'string' || !/^[a-f0-9]{12}$/.test(build)) throw new Error('Invalid production release')
  return build
}

export async function save(db: StatusDatabase, maps: MapBucket, audience: string, g: Group, edit: Change) {
  const lookup = g.file && await sourceMap(maps, g.build, g.file)
  const source = lookup && g.file && g.line && g.col ? lookup({ file: g.file, line: g.line, column: g.col }) : null
  const build = edit.status === 'open' ? null : await liveBuild()
  const result = await db.prepare(saveDecision).bind(audience, issueKey(g, source), edit.revision,
    edit.status, edit.note, Date.now(), build).run()
  return result.meta.changes === 1
}
