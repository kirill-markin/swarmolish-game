import '@fontsource/jersey-10/latin-400.css'
import './style.css'
import { parseOverview } from '../overview.ts'
import { render } from './views.ts'

const form = document.querySelector('form')!
const from = form.querySelector<HTMLInputElement>('[name=from]')!
const to = form.querySelector<HTMLInputElement>('[name=to]')!
const status = document.querySelector('#status')!
const results = document.querySelector('#results')!
const day = 86_400_000
let active: AbortController | undefined

function clearResults() {
  active?.abort()
  results.replaceChildren()
  status.textContent = 'Apply your dates to update the overview.'
  const span = (to.valueAsNumber - from.valueAsNumber) / day
  to.setCustomValidity(span < 0 || span >= 366 ? 'Select 1 to 366 consecutive UTC days.' : '')
}

async function load() {
  clearResults()
  const today = new Date().toISOString().slice(0, 10)
  from.max = to.max = today
  const audience = form.querySelector<HTMLInputElement>('[name=audience]:checked')!.value
  const qa = audience === 'qa'
  document.body.classList.toggle('qa', qa)
  if (!form.reportValidity()) return
  const controller = new AbortController()
  active = controller
  const params = new URLSearchParams({ audience, from: from.value, to: to.value })
  status.textContent = 'Loading overview…'
  try {
    const response = await fetch('/api/overview?' + params, {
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
    const overview = parseOverview(data)
    const source = qa ? 'QA only · Includes tests and entire Debug sessions' : 'Players only · Excludes tests and Debug sessions'
    const comparison = `Previous period ${overview.previousFrom} – ${overview.previousTo}`
    status.textContent = source + ' · ' + comparison + ' · UTC' + (overview.to === today ? ' · Today is partial' : '')
    render(results, overview)
  } catch (error) {
    if (controller.signal.aborted) return
    const message = document.createElement('strong')
    message.textContent = error instanceof Error ? error.message : 'Overview request failed'
    message.setAttribute('role', 'alert')
    status.replaceChildren(message)
  }
}

function lastWeek() {
  const now = Date.now()
  from.valueAsNumber = now - 6 * day
  to.valueAsNumber = now
  void load()
}

form.oninput = clearResults
form.onsubmit = event => {
  event.preventDefault()
  void load()
}
form.querySelector('fieldset')!.onchange = load
form.querySelector<HTMLButtonElement>('#week')!.onclick = lastWeek
lastWeek()
