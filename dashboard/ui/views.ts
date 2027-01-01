import type { Report } from './catalog.ts'
import type { readTraffic } from '../traffic.ts'

type Cell = string | number | null
export type Row = Record<string, Cell>

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, ...children: (string | Node)[]) {
  const node = document.createElement(tag)
  node.append(...children)
  return node
}

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const format = (value: Cell) => value === null ? '—' : typeof value === 'number' ? number.format(value) : value || '(empty)'
const heading = (key: string) => key.charAt(0).toUpperCase() + key.slice(1).replaceAll('_', ' ').replace(/ pct$/, ' %')

function summary(values: Row) {
  const list = element('dl')
  for (const [label, value] of Object.entries(values)) {
    list.append(element('div', element('dt', label), element('dd', format(value))))
  }
  return list
}

const total = (rows: Row[], key: string) => rows.reduce((sum, row) => sum + Number(row[key]), 0)

export function sessions(rows: Row[]) {
  return summary({
    'Session opens': total(rows, 'opens'), 'Game ready': total(rows, 'ready'),
    'Active sessions': total(rows, 'active_sessions'), 'Played ≥ 1 min': total(rows, 'played_one_minute'),
  })
}

export function traffic(data: Awaited<ReturnType<typeof readTraffic>>) {
  const { website, rootHtml, config, assets, cdn, origin } = data
  const groups = { Website: website, '↳ HTML': rootHtml, '↳ Config': config, '↳ Assets': assets, CDN: cdn }
  const statuses = [...new Set(Object.values(groups).flatMap(group => Object.keys(group.byStatus)))].sort()
  const rows = Object.entries(groups).map(([endpoint, group]) => ({
    endpoint, requests: group.requests, response_bytes: group.responseBytes,
    ...Object.fromEntries(statuses.map(code => ['HTTP ' + code, group.byStatus[Number(code)] ?? 0])),
  }))
  const stats = summary({
    'Website requests': website.requests, 'HTML loads': rootHtml.requests,
    'Timed origin requests': origin.timedRequests, 'Mean origin time (ms)': origin.averageMs,
  })
  const note = element('p', `${data.start} – ${data.end}. HTML, config and assets are subsets of the website total. CDN is separate.`)
  return { rows, stats, note }
}

function points(report: Report, rows: Row[], metric: string) {
  if (report.id === 'activation' || report.id === 'onboarding') {
    return report.metrics.map(key => ({ label: heading(key), value: total(rows, key) }))
  }
  const group = report.group
  if (group) {
    const groups = new Map<string, number>()
    for (const row of rows) {
      const label = format(row[group])
      const value = row[metric]
      if (typeof value === 'number') groups.set(label, (groups.get(label) ?? 0) + value)
    }
    return Array.from(groups, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)
  }
  return rows.flatMap(row => {
    const value = row[metric]
    if (typeof value !== 'number') return []
    const label = {
      retention: `${row.platform} · ${row.cohort_utc} · D${row.day_number}`,
      engagement: `${row.platform} · ${row.days}d`,
      'first-five': `${row.platform} · Min ${row.minute}`,
      audit: `${row.platform} · ${row.traffic}`,
      traffic: String(row.endpoint),
    }[report.id]
    return [{ label: String(label), value }]
  })
}

export function chart(report: Report, rows: Row[]) {
  const plots = element('div')
  const header = element('header', element('h2', report.chart))
  const selector = element('select')
  selector.setAttribute('aria-label', 'Chart metric')
  if (report.id !== 'activation' && report.id !== 'onboarding' && report.metrics.length > 1) {
    for (const metric of report.metrics) selector.add(new Option(heading(metric), metric))
    header.append(selector)
  }
  function draw() {
    const metric = selector.value || report.metrics[0]
    const bars = points(report, rows, metric)
    const pct = metric.endsWith('_pct')
    const maximum = pct ? 100 : Math.max(1, ...bars.map(point => point.value))
    plots.replaceChildren()
    if (!bars.length) plots.append(element('p', 'No measurements for this metric.'))
    for (const { label, value } of bars.slice(0, 10)) {
      const bar = element('div')
      bar.style.width = 100 * value / maximum + '%'
      const name = element('span', label)
      name.title = label
      const line = element('div', name, element('div', bar), element('b', format(value) + (pct ? '%' : '')))
      line.className = 'line'
      plots.append(line)
    }
    if (bars.length > 10) plots.append(element('small', `Showing 10 of ${number.format(bars.length)} groups`))
  }
  selector.onchange = draw
  draw()
  return element('section', header, plots)
}

export function table(rows: Row[]) {
  const table = element('table')
  const head = table.createTHead().insertRow()
  const body = table.createTBody()
  const keys = Object.keys(rows[0])
  function show(ordered: Row[]) {
    body.replaceChildren()
    for (const row of ordered) {
      const tr = body.insertRow()
      for (const key of keys) {
        const cell = tr.insertCell()
        const value = row[key]
        cell.textContent = format(value)
        if (typeof value === 'number') cell.className = 'number'
        if (/^(warning_|violation_)/.test(key) && value) cell.classList.add('issue')
      }
    }
  }
  for (const key of keys) {
    const button = element('button', heading(key))
    const th = element('th', button)
    th.title = key
    head.append(th)
    button.onclick = () => {
      const descending = th.ariaSort !== 'descending'
      for (const column of head.cells) column.removeAttribute('aria-sort')
      th.ariaSort = descending ? 'descending' : 'ascending'
      const sign = descending ? -1 : 1
      show([...rows].sort((a, b) => {
        const left = a[key], right = b[key]
        if (left === right) return 0
        if (left === null) return 1
        if (right === null) return -1
        return sign * (left < right ? -1 : 1)
      }))
    }
  }
  show(rows)
  const scroll = element('div', table)
  scroll.className = 'scroll'
  scroll.tabIndex = 0
  scroll.setAttribute('role', 'region')
  scroll.setAttribute('aria-label', 'Report details')
  const count = element('small', `${number.format(rows.length)} ${rows.length === 1 ? 'row' : 'rows'} · — unavailable`)
  return element('section', element('header', element('h2', 'Details'), count), scroll)
}
