import { failure, feedback, list, pageSize, resolvedDetail } from '../reports.ts'
import { element } from './views.ts'

export async function request(path: string, params: URLSearchParams, signal: AbortSignal): Promise<unknown> {
  const response = await fetch('/api/' + path + '?' + params, { signal, cache: 'no-store', redirect: 'manual' })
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

function message(item: ReturnType<typeof feedback>) {
  const category = element('strong', item.category)
  const body = element('div', item.message)
  body.className = 'message'
  const card = element('section',
    element('h2', category, element('small', utc(item.created_at))),
    element('p', `${item.device} · Build ${item.build}`), body)
  if (item.email) card.append(element('p', 'Reply to ', element('b', item.email)))
  if (item.attached) {
    const button = element('button', 'Show screenshot')
    button.onclick = () => {
      button.disabled = true
      button.textContent = 'Loading…'
      const image = element('img')
      image.alt = 'Game screenshot attached to this message'
      image.onload = () => button.replaceWith(image)
      image.onerror = () => {
        button.disabled = false
        button.textContent = 'Could not load screenshot. Retry'
      }
      image.src = '/api/screenshot?id=' + item.id
    }
    card.append(button)
  }
  return card
}

function trace(item: ReturnType<typeof failure>, params: URLSearchParams, signal: AbortSignal) {
  const button = element('button', 'Inspect latest')
  const box = element('div', button)
  button.onclick = async () => {
    const query = new URLSearchParams(params)
    query.delete('page')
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

function issue(item: ReturnType<typeof failure>, params: URLSearchParams, signal: AbortSignal) {
  const title = [item.exception, item.kind, item.stage].filter(Boolean).join(' · ')
  const total = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's')
  const counts = [total(item.players, 'player') + ' affected', total(item.sessions, 'session'), total(item.occurrences, 'event')].join(' · ')
  const position = item.file ? ` · ${item.file}:${item.line}:${item.col}` : ''
  return element('section', element('h2', title, element('small', utc(item.latest))),
    element('p', element('b', counts), ' · Build ', item.build, position),
    trace(item, params, signal))
}

export function inbox(results: Element, tab: 'feedback' | 'errors', data: unknown, params: URLSearchParams,
  signal: AbortSignal, page: number, navigate: (page: number) => void) {
  const cards = tab === 'feedback' ? list(data, feedback).slice(0, pageSize).map(message)
    : list(data, failure).slice(0, pageSize).map(item => issue(item, params, signal))
  if (!cards.length) results.append(element('aside', 'No ' + tab + ' for these dates.'))
  results.append(...cards)
  const more = Array.isArray(data) && data.length > pageSize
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
