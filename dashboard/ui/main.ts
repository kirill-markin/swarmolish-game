import '@fontsource/jersey-10/latin-400.css'
import './style.css'
import { sections, type Report } from './catalog.ts'
import { chart, element, sessions, table, traffic, type Row } from './views.ts'

const nav = document.querySelector('nav')!
const picker = document.querySelector<HTMLSelectElement>('#report')!
const form = document.querySelector('form')!
const audience = document.querySelector<HTMLFieldSetElement>('#audience')!
const results = document.querySelector('#results')!
const status = document.querySelector('#status')!
const routes = new Map<string, { section: string, report: Report, link: HTMLAnchorElement }>()

for (const [section, reports] of Object.entries(sections)) {
  const options = element('optgroup')
  options.label = section
  picker.append(options)
  nav.append(element('h2', section))
  for (const report of reports) {
    const link = element('a', report.title)
    link.href = '#' + report.id
    routes.set(link.hash, { section, report, link })
    nav.append(link)
    options.append(new Option(report.title, report.id))
  }
}

function filters(page: number) {
  const params = new URLSearchParams()
  if (!audience.hidden) params.set('audience', audience.querySelector<HTMLInputElement>(':checked')!.value)
  for (const [name, value] of new FormData(form)) {
    if (value) params.set(name, String(value))
  }
  if (page > 1) params.set('page', String(page))
  return params
}

function pagination(page: number, hasMore: boolean) {
  const previous = element('button', 'Previous')
  const next = element('button', 'Next')
  previous.disabled = page === 1
  next.disabled = !hasMore
  previous.onclick = () => load(page - 1)
  next.onclick = () => load(page + 1)
  return element('footer', previous, `Page ${page}`, next)
}

function validateRows(data: unknown): asserts data is Row[] {
  if (!Array.isArray(data) || data.some(row => !row || typeof row !== 'object' || Array.isArray(row) ||
    Object.values(row).some(value => value !== null && typeof value !== 'string' && !Number.isFinite(value)))) {
    throw new Error('Invalid report rows')
  }
}

let active: AbortController | undefined
function clearResults() {
  active?.abort()
  results.replaceChildren()
  status.textContent = 'Apply your filters to load this report.'
}

async function load(page: number) {
  clearResults()
  if (!form.reportValidity()) return
  const controller = new AbortController()
  active = controller
  const report = routes.get('#' + picker.value)!.report
  const params = filters(page)
  const qa = params.get('audience') === 'qa'
  const source = audience.hidden ? '' : qa ? 'QA only · Includes tests and entire Debug sessions.' :
    'Players only · Excludes tests and entire Debug sessions.'
  document.body.classList.toggle('qa', qa)
  status.textContent = 'Loading report…'
  try {
    const response = await fetch('/api/' + report.id + '?' + params, {
      signal: controller.signal, cache: 'no-store', redirect: 'manual',
    })
    if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403) {
      throw new Error('Access required. Reload this page to sign in again.')
    }
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error(`Unexpected response (HTTP ${response.status}). Reload this page to check access.`)
    }
    const data = await response.json()
    if (controller.signal.aborted) return
    if (!response.ok) throw new Error(data.error || `Request failed (HTTP ${response.status})`)
    const http = report.id === 'traffic' ? traffic(data) : null
    const rows = http ? http.rows : data.rows
    validateRows(rows)
    status.textContent = source
    if (!rows.length) {
      const message = qa ? 'No test sessions match this report.' :
        report.id === 'audit' ? 'No sessions to audit.' : 'No player data matches this report.'
      const help = element('p', 'Try another date range.')
      if (!qa && report.id !== 'audit') help.append(' For playtests, select QA & Debug.')
      results.append(element('section', element('h2', message), help))
    } else {
      if (http) results.append(http.stats, http.note)
      if (report.id === 'sessions') results.append(sessions(rows))
      results.append(chart(report, rows), table(rows))
    }
    if (report.id === 'retention' && (page > 1 || data.hasMore)) results.append(pagination(page, data.hasMore))
  } catch (error) {
    if (controller.signal.aborted) return
    results.replaceChildren()
    const message = element('strong', error instanceof Error ? error.message : 'Report request failed')
    message.setAttribute('role', 'alert')
    status.replaceChildren(message)
  }
}

function navigate() {
  const { section, report, link } = routes.get(location.hash) ?? routes.get('#sessions')!
  nav.querySelector('[aria-current]')?.removeAttribute('aria-current')
  link.setAttribute('aria-current', 'page')
  picker.value = report.id
  document.title = report.title + ' · Swarmolish Analytics'
  document.querySelector('#category')!.textContent = section + (report.id === 'traffic' ? ' / Cloudflare' : ' / D1')
  document.querySelector('h1')!.textContent = report.title
  document.querySelector('#description')!.textContent = report.description
  document.querySelector('#basis')!.textContent = (report.dates ?? 'Session start') + ' · UTC'
  audience.hidden = report.id === 'audit' || report.id === 'traffic'
  const fields: Record<string, boolean> = {
    from: report.id !== 'engagement' && report.id !== 'traffic',
    to: report.id !== 'traffic', date: report.id === 'traffic', day: report.id === 'retention',
  }
  for (const input of form.querySelectorAll('input')) {
    input.disabled = input.closest('label')!.hidden = !fields[input.name]
    if (input.type === 'date') input.max = new Date().toISOString().slice(0, 10)
  }
  window.scrollTo(0, 0)
  void load(1)
}

picker.onchange = () => { location.hash = picker.value }
window.onhashchange = navigate
form.oninput = clearResults
form.onsubmit = event => {
  event.preventDefault()
  void load(1)
}
form.onreset = () => queueMicrotask(() => load(1))
audience.onchange = () => load(1)
navigate()
