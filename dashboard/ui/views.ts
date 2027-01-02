import type { Overview, Summary } from '../overview.ts'

type Day = Overview['daily'][number]

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, ...children: (string | Node)[]) {
  const node = document.createElement(tag)
  node.append(...children)
  return node
}

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const count = (value: number | null) => value === null ? '—' : number.format(value)
function time(seconds: number | null) {
  if (seconds === null) return '—'
  if (seconds < 1) return '<1s'
  const s = Math.round(seconds)
  return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + s % 60 + 's'
}

function metric(title: string, value: string, previous: string) {
  return element('div', element('dt', title), element('dd', value), element('dd', 'Prev ' + previous))
}

function rate(n: number, total: number) {
  return total ? count(n / total * 100) + '%' : '—'
}

function bar(value: number, total: number) {
  const fill = element('div')
  fill.style.width = (total ? 100 * value / total : 0) + '%'
  const track = element('div', fill)
  track.className = 'track'
  return track
}

function funnel(current: Summary, previous: Summary) {
  const panel = element('section', element('h2', 'First session'),
    element('p', 'Share of first-time players starting fresh who reach each step in order.'))
  const steps = [
    ['opened', 'Opened game'], ['drew', 'Drew army'],
    ['captured', 'First capture'], ['captured_two', 'Second capture'],
  ] as const
  for (const [field, label] of steps) {
    const row = element('div', label, bar(current[field], current.opened), element('b', count(current[field])),
      element('b', rate(current[field], current.opened)), element('small', 'Prev ' + rate(previous[field], previous.opened)))
    row.className = 'step'
    panel.append(row)
  }
  return panel
}

function website(conversion: Overview['conversion'], loads: Overview['traffic']) {
  const traffic = element('p', 'Estimated page loads · ', element('b', loads === null ? 'Unavailable for this period' :
    `Landing ${count(loads.landing)} · Bestiary ${count(loads.bestiary)} · Game ${count(loads.game)}`),
    element('small', 'Cloudflare includes reloads, bots and tests. Conversion rates use only recorded views with sharing enabled.'))
  traffic.className = 'traffic'
  const table = element('table', element('thead', element('tr',
    ...['Page', 'Views', 'Clicked', 'Opened', 'Played'].map(title => element('th', title)))))
  const body = table.createTBody()
  for (const { page, views, clicks, clicked, opened, played } of conversion) {
    const heading = element('th', element('div', element('span', page === 'landing' ? 'Landing' : 'Bestiary'), bar(played, views)))
    heading.scope = 'row'
    const step = (value: number) => element('td', element('b', count(value)), element('small', rate(value, views)))
    body.append(element('tr', heading, element('td', count(views),
      element('small', count(clicks) + (clicks === 1 ? ' click' : ' clicks'))), step(clicked), step(opened), step(played)))
  }
  const panel = element('section', element('h2', 'Website conversion'),
    element('p', 'Each page view in this period counts once per step. Follow Play or Continue clicks to the linked game opening and active play through today.'),
    table, traffic)
  panel.className = 'progression website'
  return panel
}

function progression(steps: Overview['progression']) {
  const table = element('table', element('thead', element('tr',
    ...['Step', 'Players', 'Of start', 'Step rate'].map(title => element('th', title)))))
  const body = table.createTBody()
  const largestLoss = Math.max(0, ...steps.filter(step => step.id !== 'victory').map(step => step.reached - step.completed))
  steps.forEach(({ id, label, completed, eligible, reached, skipped }, index) => {
    const name = element('span', label)
    if (eligible !== steps[0].eligible) name.append(element('small', count(eligible) + ' eligible'))
    if (skipped) name.append(element('small', count(skipped) + ' skipped'))
    if (id === 'victory') name.append(element('small', 'Step rate from first mission'))
    else if (largestLoss && reached - completed === largestLoss) {
      name.append(element('strong', 'Largest drop · −' + count(largestLoss)))
    }
    const step = element('th', element('div', name, bar(completed, eligible)))
    step.scope = 'row'
    const row = element('tr', step, element('td', element('b', count(completed))),
      element('td', rate(completed, eligible)), element('td', index ? rate(completed, reached) : '—'))
    row.dataset.step = id
    body.append(row)
  })
  const panel = element('section', element('h2', 'Progression'),
    element('p', 'Players first seen in this period count once per step across visits through today. ',
      'After onboarding, each main or optional mission counts once, in any order. ',
      'Bars show the share of eligible starters. Step rates use the previous milestone unless marked otherwise.'), table)
  panel.className = 'progression'
  return panel
}

function retention(current: Summary, previous: Summary) {
  const list = element('dl')
  for (const day of [1, 7, 30] as const) {
    const eligible = current[`eligible_${day}`]
    const returned = current[`retained_${day}`]
    const item = metric('Day ' + day, rate(returned, eligible),
      rate(previous[`retained_${day}`], previous[`eligible_${day}`]))
    item.append(element('dd', eligible ? count(returned) + ' of ' + count(eligible) : 'No eligible players'))
    list.append(item)
  }
  return element('section', element('h2', 'Retention'),
    element('p', 'Players returning exactly 1, 7 or 30 days after first play. Return dates must be completed UTC days in this period.'), list)
}

function chart(days: Day[], title: string, key: 'dau' | 'new_players' | 'avg_seconds') {
  const format = key === 'avg_seconds' ? time : count
  const peak = Math.max(...days.map(day => day[key] ?? 0))
  const value = element('strong')
  const plot = element('div')
  plot.className = 'plot'
  const bars = days.map(day => {
    const bar = element('div')
    bar.style.height = (peak ? 100 * (day[key] ?? 0) / peak : 0) + '%'
    const column = element('div', bar)
    plot.append(column)
    return column
  })
  let selected = days.length - 1
  function select(index: number) {
    bars[selected].classList.remove('selected')
    selected = index
    bars[selected].classList.add('selected')
    const day = days[selected]
    value.textContent = day.date + ' · ' + format(day[key])
    plot.setAttribute('aria-valuenow', String(selected))
    plot.setAttribute('aria-valuetext', value.textContent)
  }
  plot.tabIndex = 0
  plot.setAttribute('role', 'slider')
  plot.setAttribute('aria-label', title + ' by day')
  plot.setAttribute('aria-valuemin', '0')
  plot.setAttribute('aria-valuemax', String(selected))
  plot.onkeydown = event => {
    const positions: Record<string, number> = {
      ArrowLeft: selected - 1, ArrowDown: selected - 1, ArrowRight: selected + 1, ArrowUp: selected + 1,
      Home: 0, End: days.length - 1,
    }
    if (!Object.hasOwn(positions, event.key)) return
    event.preventDefault()
    select(Math.max(0, Math.min(days.length - 1, positions[event.key])))
  }
  plot.onpointerdown = plot.onpointermove = event => {
    const rect = plot.getBoundingClientRect()
    const index = Math.floor((event.clientX - rect.left) / rect.width * days.length)
    if (bars[index] && index !== selected) select(index)
  }
  select(selected)
  const high = peak ? 'Peak ' + format(peak) : ''
  return element('article', element('h3', title, element('small', high)), value, plot,
    element('footer', days[0].date, element('span', days.at(-1)!.date)))
}

export function render(results: Element, { current: c, previous: p, daily, progression: steps, conversion, traffic }: Overview) {
  const audience = element('section', element('h2', 'Audience'),
    element('p', 'New players in this period and active players over the last 1, 7 and 30 days through the end date.'),
    element('dl', metric('New players', count(c.new_players), count(p.new_players)),
      metric('DAU', count(c.dau), count(p.dau)), metric('WAU', count(c.wau), count(p.wau)),
      metric('MAU', count(c.mau), count(p.mau))))
  const engagement = element('section', element('h2', 'Engagement'),
    element('p', 'Active time per session and sessions per active player.'),
    element('dl', metric('Average', time(c.avg_seconds), time(p.avg_seconds)),
      metric('Median', time(c.median_seconds), time(p.median_seconds)),
      metric('Sessions / player', count(c.sessions_per_player), count(p.sessions_per_player))))
  results.replaceChildren(audience, engagement, funnel(c, p), retention(c, p))
  if (!c.new_players && !c.opened && c.avg_seconds === null) {
    results.prepend(element('aside', 'No new players or active play in this period. Try a different date range or audience.'))
  } else if (daily.length > 1) {
    results.append(element('section', element('h2', 'Daily trends'),
      element('div', chart(daily, 'New players', 'new_players'), chart(daily, 'Active players', 'dau'),
        chart(daily, 'Average session', 'avg_seconds'))))
  }
  results.append(website(conversion, traffic), progression(steps))
}
