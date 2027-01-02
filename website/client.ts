import './continue.ts'
import './hero.ts'
import { access, eventContext, playKey, setSharing } from '../src/analytics-access.ts'
import { attribution, websiteParams } from '../src/analytics-attribution.ts'
import { choiceKey, playerKey, sharingChoice } from '../src/analytics-consent.ts'
import { delivery } from '../src/analytics-delivery.ts'
import { disableSharing } from '../src/locale/en/privacy.ts'

const params = new URLSearchParams(location.search)
const tags = attribution('website', params, document.referrer)
const forward = websiteParams(params, tags)
if (forward.size) {
  for (const link of document.links) {
    if (link.origin !== location.origin || link.getAttribute('href')?.startsWith('#')) continue
    const url = new URL(link.href)
    if (url.pathname === location.pathname && url.hash) url.search = location.search
    else for (const [key, value] of forward) url.searchParams.set(key, value)
    link.href = url.href
  }
}

async function observe(viewedAt: number) {
  const controls = new AbortController()
  const { signal } = controls
  const out = delivery()
  const disable = document.querySelector<HTMLButtonElement>('[data-sharing]')!
  function stop() {
    controls.abort()
    disable.hidden = true
    out.stop()
  }
  window.addEventListener('pagehide', () => {
    out.drain()
    stop()
  }, { signal })
  const policy = await access(params)
  if (signal.aborted || !policy || policy.platform !== 'website') return
  const { requireConsent, isTest } = policy
  const choice = sharingChoice(localStorage, requireConsent)
  if (choice !== 'explicit' && choice !== 'automatic') return
  disable.textContent = disableSharing
  disable.hidden = false
  disable.addEventListener('click', () => {
    stop()
    setSharing(false)
  }, { signal })
  const page = location.pathname === '/' ? 'landing' : location.pathname.startsWith('/bestiary/') ? 'bestiary' : undefined
  if (!page) return
  const { source, ...marketing } = tags
  const context = eventContext('website', choice, isTest, undefined, source)
  let sequence = 1
  out.add({ ...context, event_id: crypto.randomUUID(), event_seq: sequence, occurred_at: viewedAt,
    event_type: 'site_view', properties: { page, ...marketing } })
  function current() {
    if (sharingChoice(localStorage, requireConsent) === choice && localStorage.getItem(playerKey) === context.player_id) return true
    stop()
    return false
  }
  window.addEventListener('storage', event => {
    if (event.key === choiceKey || event.key === playerKey || event.key === null) current()
  }, { signal })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) out.drain()
  }, { signal })
  const play = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button > 1 || !(event.target instanceof Element)) return
    const link = event.target.closest('a')
    if (!link || link.origin !== location.origin || link.pathname !== '/play' || !current()) return
    const event_id = crypto.randomUUID()
    const occurred_at = Date.now()
    out.add({ ...context, event_type: 'site_play', properties: { page }, occurred_at, event_id, event_seq: ++sequence })
    out.drain()
    if (!event.button && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && !link.target) {
      sessionStorage.setItem(playKey, occurred_at + ':' + event_id)
    }
  }
  document.addEventListener('click', play, { signal })
  document.addEventListener('auxclick', play, { signal })
}

function start(viewedAt: number) {
  observe(viewedAt).catch(error => console.warn('Website statistics unavailable.', error))
}

start(Math.round(performance.timeOrigin))
window.addEventListener('pageshow', event => {
  if (event.persisted) start(Date.now())
})
