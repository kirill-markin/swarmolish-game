import '@fontsource/jersey-10/latin-400.css'
import './style.css'
import { parseOverview } from '../overview.ts'
import { render } from './views.ts'
import { inbox, request } from './inbox.ts'

const form = document.querySelector('form')!
const from = form.querySelector<HTMLInputElement>('[name=from]')!
const to = form.querySelector<HTMLInputElement>('[name=to]')!
const audience = form.querySelector('fieldset')!
const issueFilter = document.querySelector<HTMLFieldSetElement>('#issue-filter')!
const feedbackStatus = document.querySelector<HTMLFieldSetElement>('#feedback-status')!
const status = document.querySelector('#status')!
const results = document.querySelector('#results')!
const day = 86_400_000
let active: AbortController | undefined

function clearResults() {
  active?.abort()
  results.replaceChildren()
  for (const count of issueFilter.querySelectorAll('small')) count.remove()
  status.textContent = 'Apply your dates to update this report.'
  const span = (to.valueAsNumber - from.valueAsNumber) / day
  to.setCustomValidity(span < 0 || span >= 366 ? 'Select 1 to 366 consecutive UTC days.' : '')
}

async function load(page: number) {
  clearResults()
  const tab = location.hash === '#feedback' ? 'feedback' : location.hash === '#errors' ? 'errors' : 'overview'
  const title = tab[0].toUpperCase() + tab.slice(1)
  document.title = title + ' · Swarmolish Analytics'
  form.querySelector('h1')!.textContent = title
  for (const link of document.querySelectorAll<HTMLAnchorElement>('nav a')) {
    link.ariaCurrent = link.hash === '#' + tab ? 'page' : null
  }
  const today = new Date().toISOString().slice(0, 10)
  from.max = to.max = today
  audience.hidden = tab === 'feedback'
  issueFilter.hidden = tab !== 'errors'
  feedbackStatus.hidden = tab !== 'feedback'
  results.classList.toggle('inbox', tab !== 'overview')
  const qa = !audience.hidden && form.querySelector<HTMLInputElement>('[name=audience]:checked')!.value === 'qa'
  document.body.classList.toggle('qa', qa)
  if (!form.reportValidity()) return
  const controller = new AbortController()
  active = controller
  const params = new URLSearchParams({ from: from.value, to: to.value })
  if (!audience.hidden) params.set('audience', qa ? 'qa' : 'players')
  if (!issueFilter.hidden) params.set('status', issueFilter.querySelector<HTMLInputElement>('input:checked')!.value)
  if (tab === 'feedback') params.set('status', feedbackStatus.querySelector<HTMLInputElement>(':checked')!.value)
  if (page) params.set('page', String(page))
  status.textContent = 'Loading ' + tab + '…'
  try {
    const data = await request(tab, params, controller.signal)
    if (controller.signal.aborted) return
    const source = qa ? 'QA only · Includes tests and entire Debug sessions' : 'Players only · Excludes tests and Debug sessions'
    const period = ' · UTC' + (to.value === today ? ' · Today is partial' : '')
    if (tab !== 'overview') {
      const submissions = params.get('status') === 'reviewed' ? 'Reviewed' : 'Open'
      status.textContent = (tab === 'feedback' ? submissions + ' · Newest first' : source + ' · Most players affected first') + period
      inbox(results, tab, data, params, controller.signal, page, navigate)
      return
    }
    const overview = parseOverview(data)
    const comparison = `Previous period ${overview.previousFrom} – ${overview.previousTo}`
    status.textContent = source + ' · ' + comparison + period
    render(results, overview)
  } catch (error) {
    if (controller.signal.aborted) return
    const message = document.createElement('strong')
    message.textContent = error instanceof Error ? error.message : 'Report request failed'
    message.setAttribute('role', 'alert')
    status.replaceChildren(message)
  }
}

function navigate(page: number) {
  void load(page)
  window.scrollTo(0, 0)
}
function refresh() {
  navigate(0)
}

function lastWeek() {
  const now = Date.now()
  from.valueAsNumber = now - 6 * day
  to.valueAsNumber = now
  refresh()
}

form.oninput = clearResults
form.onsubmit = event => {
  event.preventDefault()
  refresh()
}
audience.onchange = refresh
issueFilter.onchange = refresh
feedbackStatus.onchange = refresh
form.querySelector<HTMLButtonElement>('#week')!.onclick = lastWeek
window.onhashchange = refresh
lastWeek()
