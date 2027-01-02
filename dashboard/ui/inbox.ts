import { errorReport, feedback, list, pageSize, resolvedDetail } from '../reports.ts'
import { element } from './views.ts'

type Issue = ReturnType<typeof errorReport>['items'][number]

let pendingStatus: Promise<void> | undefined

export async function request(path: string, params: URLSearchParams, signal: AbortSignal): Promise<unknown> {
  if (path === 'feedback' && pendingStatus) await pendingStatus
  return readResponse(await fetch('/api/' + path + '?' + params, { signal, cache: 'no-store', redirect: 'manual' }))
}

async function readResponse(response: Response): Promise<unknown> {
  if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403) {
    throw new Error('Access required. Reload this page to sign in again.')
  }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(`Unexpected response (HTTP ${response.status}). Reload this page to check access.`)
  }
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || `Request failed (HTTP ${response.status})`)
  return data
}

function utc(ms: number) {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ') + ' UTC'
}

type Submission = ReturnType<typeof feedback>

async function changeStatus(item: Submission) {
  const status = item.status === 'open' ? 'reviewed' : 'open'
  const data = await readResponse(await fetch('/api/feedback-status', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'manual',
    body: JSON.stringify({ id: item.id, status }),
  }))
  if (!data || typeof data !== 'object' || !('id' in data) || data.id !== item.id ||
      !('status' in data) || data.status !== status) throw new Error('Could not confirm the new feedback status.')
}

function message(item: Submission, save: (item: Submission) => Promise<void>) {
  const category = element('strong', item.category)
  const body = element('div', item.message)
  body.className = 'message'
  const card = element('section',
    element('h2', category, element('small', utc(item.created_at))),
    element('p', `${item.device} · Build ${item.build}`), body)
  if (item.email) card.append(element('p', 'Reply to ', element('b', item.email)))
  const label = item.status === 'open' ? 'Mark as reviewed' : 'Reopen'
  const action = element('button', label)
  action.name = 'change-status'
  const alert = element('p')
  alert.setAttribute('role', 'alert')
  alert.hidden = true
  action.onclick = async () => {
    alert.hidden = true
    action.textContent = 'Saving…'
    try {
      await save(item)
    } catch (error) {
      action.textContent = label
      alert.textContent = error instanceof Error ? error.message : 'Could not change feedback status.'
      alert.hidden = false
    }
  }
  const actions = element('div', action)
  actions.className = 'actions'
  card.append(actions, alert)
  if (item.attached) {
    const button = element('button', 'Show screenshot')
    button.onclick = () => {
      button.disabled = true
      button.textContent = 'Loading…'
      const image = element('img')
      image.alt = 'Game screenshot attached to this message'
      image.onload = () => {
        button.remove()
        card.append(image)
      }
      image.onerror = () => {
        button.disabled = false
        button.textContent = 'Could not load screenshot. Retry'
      }
      image.src = '/api/screenshot?id=' + item.id
    }
    actions.append(button)
  }
  return card
}

function trace(item: Issue, params: URLSearchParams, signal: AbortSignal) {
  const button = element('button', 'Inspect latest')
  const box = element('div', button)
  button.onclick = async () => {
    const query = new URLSearchParams(params)
    query.delete('page')
    query.delete('status')
    query.set('id', item.id)
    button.disabled = true
    button.textContent = 'Loading…'
    try {
      const row = resolvedDetail(await request('error', query, signal))
      if (signal.aborted) return
      const environment = [row.platform, row.device, row.os, row.browser].filter(Boolean).join(' · ')
      const frames = row.frames.map(({ file, line, column }, index) => {
        const source = row.sources[index]
        const location = element('code', `${file}:${line}:${column}`)
        return source ? element('li', element('code', source), ' · ', location) : element('li', location, ' · No source mapping')
      })
      box.replaceChildren(element('h3', 'Latest occurrence'), element('p', environment),
        element('h3', 'Stack'), frames.length ? element('ol', ...frames) : element('p', 'No stack recorded.'),
        element('h3', 'Recent events in this session'), element('p', row.actions.join(' → ') || 'No prior events recorded.'))
      if (row.last_action && row.last_action !== 'none') box.append(element('p', 'Last action · ', row.last_action))
    } catch (error) {
      if (signal.aborted) return
      button.disabled = false
      button.textContent = 'Retry'
      const alert = element('p', error instanceof Error ? error.message : 'Could not load error details.')
      alert.setAttribute('role', 'alert')
      box.replaceChildren(alert, button)
    }
  }
  return box
}

function actions(item: Issue, audience: string, signal: AbortSignal, refresh: () => void) {
  const note = element('input')
  note.maxLength = 500
  note.placeholder = 'Optional note'
  note.setAttribute('aria-label', 'Note for this status change')
  const alert = element('div')
  alert.setAttribute('role', 'alert')
  const row = element('div', note)
  row.className = 'issue-actions'
  const choices: ['open' | 'resolved' | 'ignored', string][] = item.status === 'open' || item.status === 'regression'
    ? [['resolved', 'Resolve'], ['ignored', 'Ignore']] : [['open', 'Reopen']]
  for (const [status, label] of choices) {
    const button = element('button', label)
    button.onclick = async () => {
      alert.textContent = ''
      note.disabled = true
      for (const action of row.querySelectorAll('button')) action.disabled = true
      button.textContent = 'Saving…'
      try {
        const result = await readResponse(await fetch('/api/error-status?' + new URLSearchParams({ audience }), {
          method: 'POST', signal, redirect: 'manual', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id, revision: item.revision, status, note: note.value.trim() }),
        }))
        if (!result || typeof result !== 'object' || !('ok' in result) || result.ok !== true) {
          throw new Error('Unconfirmed status change. Refresh to check.')
        }
        if (!signal.aborted) refresh()
      } catch (error) {
        if (signal.aborted) return
        alert.textContent = error instanceof Error ? error.message : 'Could not change status.'
        note.disabled = false
        for (const action of row.querySelectorAll('button')) action.disabled = false
        button.textContent = label
      }
    }
    row.append(button)
  }
  return element('div', row, alert)
}

function issue(item: Issue, params: URLSearchParams, signal: AbortSignal, refresh: () => void) {
  const title = [item.exception, item.kind, item.stage].filter(Boolean).join(' · ')
  const total = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's')
  const counts = [total(item.players, 'player') + ' affected', total(item.sessions, 'session'), total(item.occurrences, 'event')].join(' · ')
  const position = item.file ? ` · ${item.file}:${item.line}:${item.col}` : ''
  const badge = element('strong', item.status[0].toUpperCase() + item.status.slice(1))
  badge.className = 'badge ' + item.status
  const card = element('section', element('h2', element('span', badge, title), element('small', utc(item.latest))),
    element('p', element('b', counts), ' · Build ', item.build, position))
  if (item.changed !== null) {
    const action = { open: 'Reopened', resolved: 'Resolved', ignored: 'Ignored', regression: 'Previously resolved' }[item.status]
    const build = item.closedBuild ? ' · Closed on build ' + item.closedBuild : ''
    card.append(element('p', action + ' ' + utc(item.changed) + build, item.note ? ' · ' + item.note : ''))
  }
  const controls = element('div', trace(item, params, signal), actions(item, params.get('audience')!, signal, refresh))
  controls.className = 'issue-controls'
  card.append(controls)
  return card
}

function compatibility(rows: ReturnType<typeof errorReport>['graphics']) {
  const summary = element('section', element('h2', 'Graphics compatibility'))
  for (const row of rows) {
    const name = row.code === 'webgl2' ? 'WebGL 2' : 'Canvas 2D'
    summary.append(element('p', element('b', name), ` · Failed starts ${row.failed} · Failed retries ${row.retry_failed} · Recovered ${row.recovered}`))
  }
  return summary
}

export function inbox(results: Element, tab: 'feedback' | 'errors', data: unknown, params: URLSearchParams,
  signal: AbortSignal, page: number, navigate: (page: number) => void) {
  async function save(item: Submission) {
    const buttons = results.querySelectorAll<HTMLButtonElement>('button[name=change-status]')
    for (const button of buttons) button.disabled = true
    pendingStatus = changeStatus(item)
    try {
      await pendingStatus
      if (!signal.aborted) refresh()
    } finally {
      pendingStatus = undefined
      for (const button of buttons) button.disabled = false
    }
  }
  const report = tab === 'errors' ? errorReport(data) : null
  if (report) {
    for (const [status, count] of Object.entries(report.counts)) {
      document.querySelector(`#issue-filter input[value="${status}"] + span`)!.append(element('small', ` (${count})`))
    }
    if (report.graphics.length) results.append(compatibility(report.graphics))
  }
  const messages = report ? [] : list(data, feedback)
  const size = report ? report.items.length : messages.length
  const refresh = () => navigate(page && size === 1 && params.get('status') !== 'all' ? page - 1 : page)
  const cards = report ? report.items.slice(0, pageSize).map(item => issue(item, params, signal, refresh))
    : messages.slice(0, pageSize).map(item => message(item, save))
  const filter = params.get('status')
  const label = filter && filter !== 'all' ? filter + ' ' + tab : tab
  if (!cards.length) results.append(element('aside', 'No ' + label + ' for these dates.'))
  results.append(...cards)
  const more = size > pageSize
  if (page || more) {
    const previous = element('button', 'Previous')
    const next = element('button', 'Next')
    previous.disabled = !page
    next.disabled = !more
    previous.onclick = () => navigate(page - 1)
    next.onclick = () => navigate(page + 1)
    results.append(element('footer', previous, 'Page ' + (page + 1), next))
  }
}
