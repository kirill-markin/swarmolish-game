import { analyticsPlatform, type AnalyticsPlatform } from './platforms.ts'
import { legacyTotals } from './stat-content.ts'
import type { Fact, Sink } from './analytics.ts'
import type { AnalyticsEvent, EventContext, TrackArgs } from './analytics-schema.ts'
import { automaticKey, choiceKey, permission, playerKey, sharingChoice } from './analytics-consent.ts'
import { delivery, endpoint, requestOptions } from './analytics-delivery.ts'
import * as privacy from './locale/en/privacy.ts'
import { welcome } from './analytics-choice.ts'
import './analytics.css'

const campaignKey = 'swarmolish.analyticsCampaign'
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/

function source(platform: string) {
  const tag = new URLSearchParams(location.search).get('utm_source')?.toLowerCase()
  if (tag && /^[a-z][a-z0-9_-]{0,31}$/.test(tag)) return tag
  if (platform === 'itch') return 'itch'
  if (!document.referrer) return 'direct'
  const host = new URL(document.referrer).hostname
  return ['reddit', 'discord', 'youtube', 'tiktok', 'google', 'bing', 'facebook', 'x', 'itch']
    .find(site => host === site + '.com' || host.endsWith('.' + site + '.com') || host === site + '.io') ?? 'other'
}

function device() {
  if (matchMedia('(pointer: coarse)').matches) return Math.min(screen.width, screen.height) >= 600 ? 'tablet' : 'mobile'
  return 'desktop'
}

function session(platform: AnalyticsPlatform, collection_mode: EventContext['collection_mode'],
  run: string | undefined, returning: boolean, imported: boolean) {
  const stored = localStorage.getItem(playerKey)
  const player_id = stored && uuid.test(stored) ? stored : crypto.randomUUID()
  if (stored !== player_id) localStorage.setItem(playerKey, player_id)
  // A new campaign, import or opt-out breaks the link with the previous campaign.
  const [previous, id] = (localStorage.getItem(campaignKey) ?? '').split(':')
  const campaign_id = run && previous === run && uuid.test(id)
    ? id : crypto.randomUUID()
  if (run && id !== campaign_id) localStorage.setItem(campaignKey, run + ':' + campaign_id)
  const context: EventContext = {
    player_id, platform, campaign_id, session_id: crypto.randomUUID(), schema_version: 3, collection_mode,
    game_version: import.meta.env.VITE_SWARM_VERSION, source: source(platform), device: device(),
  }
  const out = delivery()
  function accept(fact: Fact) {
    const properties = fact.event_type === 'combat_totals' && 'counts' in fact.properties
      ? { counts: Object.fromEntries(legacyTotals(Object.entries(fact.properties.counts))) }
      : fact.properties
    out.add({ ...context, ...fact, properties, event_id: crypto.randomUUID() } as AnalyticsEvent)
    if (fact.event_type === 'save_imported') out.drain()
  }
  function record(...[event_type, properties]: TrackArgs) {
    accept({ event_type, properties, occurred_at: Date.now() })
  }

  accept({ event_type: 'game_opened', properties: { returning, imported }, occurred_at: Math.round(performance.timeOrigin) })
  let since: number | undefined
  let playing: boolean | undefined
  function heartbeat() {
    if (since === undefined) return
    const now = performance.now()
    const activeMs = Math.round(now - since)
    if (activeMs > 0) record('play_time', { activeMs })
    since = now
  }
  function leave() {
    heartbeat()
    since = undefined
    out.drain()
  }
  function visibility() {
    if (document.hidden) leave()
  }
  const interval = setInterval(heartbeat, 30000)
  window.addEventListener('pagehide', leave)
  document.addEventListener('visibilitychange', visibility)
  return {
    accept,
    playing(active: boolean) {
      if (active === playing) return
      heartbeat()
      if (playing !== undefined) record(active ? 'game_resumed' : 'game_paused', {})
      playing = active
      since = active ? performance.now() : undefined
    },
    stop() {
      out.stop()
      clearInterval(interval)
      window.removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', visibility)
    },
  }
}

export async function connect(run: string | undefined, returning: boolean, imported: boolean,
  pause: (open: boolean) => void, resetMetrics?: () => void): Promise<Sink | undefined> {
  const params = new URLSearchParams(location.search)
  if (params.get('welcome') === 'preview') {
    const dismiss = welcome(() => dismiss(), pause)
    return
  }
  if (navigator.webdriver || params.get('analytics') === 'off') return
  const detected = analyticsPlatform(location.origin)
  if (!detected || detected !== import.meta.env.VITE_SWARM_PLATFORM) return
  const platform = detected
  if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return
  const config = await fetch(endpoint + 'config', { ...requestOptions, signal: AbortSignal.timeout(5000) })
  if (!config.ok) return
  const policy = await config.json()
  if (policy.enabled !== true) return
  let client: Sink | undefined
  let playing: boolean | undefined
  let ready: Fact | undefined
  let dismiss: (() => void) | undefined
  const checkbox = document.createElement('input')
  checkbox.id = 'share-analytics'
  checkbox.type = 'checkbox'
  checkbox.onchange = event => {
    event.stopPropagation()
    choose(checkbox.checked)
  }
  function stopSharing() {
    dismiss?.()
    dismiss = undefined
    client?.stop()
    client = undefined
    checkbox.checked = false
  }
  function choose(enabled: boolean) {
    const acceptedTerms = !!dismiss
    stopSharing()
    try {
      if (acceptedTerms) localStorage.setItem('swarmolish.terms', 'v1')
      localStorage.setItem(choiceKey, enabled ? permission : 'no')
      if (enabled) refresh()
      else {
        localStorage.removeItem(playerKey)
        localStorage.removeItem(campaignKey)
        localStorage.removeItem(automaticKey)
      }
    } catch (error) {
      console.warn('Cannot update game analytics preference.', error)
    }
  }
  function refresh() {
    const choice = sharingChoice(localStorage, policy.requireConsent !== false)
    if (choice === 'off') return
    if (choice === 'explicit' || choice === 'automatic') {
      if (choice === 'automatic') localStorage.setItem(automaticKey, 'v2')
      if (playing !== undefined) resetMetrics?.()
      client = session(platform, choice, run, returning, imported)
      if (ready) client.accept(ready)
      if (playing !== undefined) client.playing(playing)
      checkbox.checked = true
      return
    }
    dismiss = welcome(choose, pause)
  }
  refresh()
  // The game menu is loaded independently, sometimes after the first frame.
  const menu = document.getElementById('menu-body')!
  const observer = new MutationObserver(settings)
  observer.observe(menu, { childList: true })
  function settings() {
    const target = document.getElementById('analytics-settings')
    if (!target) return
    observer.disconnect()
    target.innerHTML = `<fieldset><legend>${privacy.title}</legend><label>${privacy.sharing}</label><div></div></fieldset>`
    target.querySelector('label')!.prepend(checkbox)
    target.querySelector('div')!.textContent = privacy.notice
    target.hidden = false
  }
  settings()
  function sync(event: StorageEvent) {
    if (event.key !== choiceKey && event.key !== null) return
    stopSharing()
    if (event.newValue === null) return
    // Re-read the current choice so an older event cannot undo another tab's refusal.
    try {
      refresh()
    } catch (error) {
      console.warn('Cannot sync game analytics preference.', error)
    }
  }
  window.addEventListener('storage', sync)
  return {
    accept(fact) {
      if (fact.event_type === 'game_ready') ready = fact
      client?.accept(fact)
    },
    playing(active) {
      playing = active
      client?.playing(active)
    },
    stop() {
      stopSharing()
      observer.disconnect()
      window.removeEventListener('storage', sync)
      document.getElementById('analytics-settings')?.replaceChildren()
    },
  }
}
