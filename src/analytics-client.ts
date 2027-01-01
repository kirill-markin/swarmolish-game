import { diagnostic, errorFilter } from './analytics-errors.ts'
import { device } from './device.ts'
import { analyticsPlatform, type AnalyticsPlatform } from './platforms.ts'
import { isLastAction } from './analytics-schema.ts'
import { noteAction, startActions, stopActions, takeActions } from './play-metrics.ts'
import { analyticsTotals } from './stat-content.ts'
import type { Fact, Sink } from './analytics.ts'
import type { AnalyticsEvent, EventContext, MenuName, PauseReason, TrackArgs } from './analytics-schema.ts'
import { automaticKey, choiceKey, permission, playerKey, sharingChoice, testMode } from './analytics-consent.ts'
import { delivery, endpoint, requestOptions } from './analytics-delivery.ts'
import { startCameraMetrics, stopCameraMetrics, takeCameraMetrics } from './camera-metrics.ts'
import * as privacy from './locale/en/privacy.ts'
import { welcome } from './analytics-choice.ts'
import { createActivity } from './analytics-time.ts'
import { journalTabs } from './journal-tabs.ts'
import { sampleState, type ReadState } from './analytics-state.ts'
import './analytics.css'

const campaignKey = 'swarmolish.analyticsCampaign'
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/

function attribution() {
  const params = new URLSearchParams(location.search)
  function tag(name: string) {
    const value = params.get('utm_' + name)?.toLowerCase()
    return value && /^[a-z0-9_-]{1,40}$/.test(value) ? value : ''
  }
  return { medium: tag('medium'), campaign: tag('campaign'), content: tag('content') }
}

function source(platform: string) {
  const tag = new URLSearchParams(location.search).get('utm_source')?.toLowerCase()
  if (tag && /^[a-z][a-z0-9_-]{0,31}$/.test(tag)) return tag
  if (platform === 'itch') return 'itch'
  if (!document.referrer) return 'direct'
  const host = new URL(document.referrer).hostname
  return ['reddit', 'discord', 'youtube', 'tiktok', 'google', 'bing', 'facebook', 'x', 'itch']
    .find(site => host === site + '.com' || host.endsWith('.' + site + '.com') || host === site + '.io') ?? 'other'
}

const dialogs = new Map<string, MenuName>([
  ['menu', 'settings'], ['army-picker', 'army'], ['journal', 'journal'], ['handbook', 'handbook'],
  ['kingdom-cast', 'kingdomCast'],
])

const assets = import.meta.url.slice(0, import.meta.url.lastIndexOf('/') + 1)

function eventContext(platform: AnalyticsPlatform, collection_mode: EventContext['collection_mode'], is_test: boolean,
  run: string | undefined): EventContext {
  const stored = localStorage.getItem(playerKey)
  const player_id = stored && uuid.test(stored) ? stored : crypto.randomUUID()
  if (stored !== player_id) localStorage.setItem(playerKey, player_id)
  // A new campaign, import or opt-out breaks the link with the previous campaign.
  const [previous, id] = (localStorage.getItem(campaignKey) ?? '').split(':')
  const campaign_id = run && previous === run && uuid.test(id)
    ? id : crypto.randomUUID()
  if (run && id !== campaign_id) localStorage.setItem(campaignKey, run + ':' + campaign_id)
  return {
    player_id, platform, campaign_id, session_id: crypto.randomUUID(), schema_version: 12, collection_mode, is_test,
    is_debug: document.getElementById('debug')?.hidden === false,
    game_version: import.meta.env.VITE_SWARM_VERSION, source: source(platform), device: device(),
  }
}

function session(context: EventContext, returning: boolean, imported: boolean, read: ReadState): Sink {
  const out = delivery()
  const firstFailure = errorFilter()
  let ready = false
  let sequence = 0
  function enqueue(fact: Fact) {
    // Keep the marker on later batches even if the opening request is lost.
    if (fact.event_type.startsWith('debug_')) context.is_debug = true
    const properties = fact.event_type === 'combat_totals' && 'counts' in fact.properties
      ? { counts: Object.fromEntries(analyticsTotals(Object.entries(fact.properties.counts))) }
      : fact.properties
    out.add({ ...context, event_type: fact.event_type, occurred_at: fact.occurred_at, properties,
      event_id: crypto.randomUUID(), event_seq: ++sequence } as AnalyticsEvent)
  }
  function record(...[event_type, properties]: TrackArgs) {
    enqueue({ event_type, properties, occurred_at: Date.now() })
  }
  function flushActions() {
    const counts = takeActions()
    if (counts) record('action_totals', { counts })
    const activity = takeCameraMetrics()
    if (activity) record('camera_activity', activity)
  }

  startActions()
  enqueue({ event_type: 'game_opened', properties: { returning, imported, ...attribution() },
    occurred_at: Math.round(performance.timeOrigin) })
  let since: number | undefined
  let playing: boolean | undefined
  let backgrounded = document.hidden
  let focused = !backgrounded && document.hasFocus()
  let interrupted = false
  const activity = createActivity(performance.now(), focused, record)
  // Use the live dialogs for the initial state. A buffered open may have closed before connection.
  const connectedAt = Date.now()
  for (const [id, menu] of dialogs) {
    if (document.querySelector('#' + id + '[open]')) {
      activity.observe(performance.now(), { event_type: 'menu_opened', properties: { menu } })
    }
  }
  const tab = journalTabs.find(id => document.querySelector('#journal[open] #' + id + '-tab[aria-selected="true"]'))
  if (tab) activity.observe(performance.now(), { event_type: 'journal_tab_selected', properties: { tab } })

  function checkpoint() {
    heartbeat()
    activity.flush(performance.now())
    // The automatic pause runs before the blur or pagehide listener.
    sampleState(read, activity.screen(), !!playing || interrupted, record)
  }
  function heartbeat() {
    flushActions()
    if (since === undefined) return
    const now = performance.now()
    const activeMs = Math.round(now - since)
    if (activeMs > 0) record('play_time', { activeMs })
    since = now
  }
  function leave() {
    if (!backgrounded) {
      backgrounded = true
      focus()
      since = undefined
      record('session_backgrounded', {})
    }
    out.drain()
  }
  function visibility() {
    if (document.hidden) return leave()
    if (backgrounded) {
      backgrounded = false
      record('session_foregrounded', {})
    }
    focus()
  }
  function focus(event?: Event) {
    const active = event?.type !== 'blur' && !backgrounded && document.hasFocus()
    if (focused === active) return
    focused = active
    activity.focus(performance.now(), active)
    if (active) interrupted = false
    else checkpoint()
  }
  const methods = new Set<string>()
  function input(event: Event) {
    activity.input(performance.now())
    const method = event.type === 'keydown' ? 'keyboard'
      : event.type === 'pointerdown' ? (event as PointerEvent).pointerType : undefined
    if ((method === 'mouse' || method === 'touch' || method === 'keyboard' || method === 'pen') && !methods.has(method)) {
      methods.add(method)
      record('control_used', { method })
    }
  }
  function close(event: Event) {
    if (!(event.target instanceof HTMLDialogElement) || event.target.open) return
    const menu = dialogs.get(event.target.id)
    if (menu) activity.close(performance.now(), menu)
  }
  const interval = setInterval(() => {
    if (focused) checkpoint()
  }, 30000)
  const inputs = ['keydown', 'pointerdown', 'pointermove', 'wheel']
  for (const name of inputs) window.addEventListener(name, input, { capture: true, passive: true })
  document.addEventListener('close', close, true)
  window.addEventListener('focus', focus)
  window.addEventListener('blur', focus)
  startCameraMetrics()
  window.addEventListener('pagehide', leave)
  window.addEventListener('pageshow', visibility)
  document.addEventListener('visibilitychange', visibility)
  return {
    accept(fact) {
      if ('cause' in fact) {
        const properties = diagnostic(fact.properties.kind, ready ? 'play' : 'startup', fact.cause, assets, navigator.userAgent)
        if (firstFailure(properties)) enqueue({ event_type: 'game_error', properties, occurred_at: fact.occurred_at })
        return
      }
      const { event_type, properties } = fact
      if (event_type === 'game_ready') ready = true
      const automatic = (event_type === 'wizard_order' && 'outcome' in properties &&
        (properties.outcome === 'reached' || properties.outcome === 'cancelled')) ||
        (event_type === 'kingdom_action' && 'kind' in properties &&
          (properties.kind === 'autoFound' || properties.kind === 'secondLife'))
      if (!automatic && isLastAction(event_type)) noteAction(event_type)
      const reloading = event_type === 'save_imported' || event_type === 'campaign_reset'
      if (reloading) checkpoint()
      const bufferedMenu = fact.occurred_at < connectedAt &&
        (event_type === 'menu_opened' || event_type === 'journal_tab_selected')
      if (!bufferedMenu) activity.observe(performance.now(), fact)
      enqueue(fact)
      if (reloading) out.drain()
    },
    playing(active: boolean, reason?: PauseReason) {
      if (active === playing) return
      heartbeat()
      if (playing !== undefined) {
        if (active) record('game_resumed', {})
        else {
          record('game_paused', { reason: reason ?? 'other' })
          interrupted = reason === 'background'
          if (!interrupted && reason !== 'menu') sampleState(read, activity.screen(), false, record)
        }
      }
      if (playing === undefined) sampleState(read, activity.screen(), active, record)
      playing = active
      since = active ? performance.now() : undefined
    },
    stop() {
      out.stop()
      stopCameraMetrics()
      stopActions()
      clearInterval(interval)
      for (const name of inputs) window.removeEventListener(name, input, true)
      document.removeEventListener('close', close, true)
      window.removeEventListener('focus', focus)
      window.removeEventListener('blur', focus)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', visibility)
      document.removeEventListener('visibilitychange', visibility)
    },
  }
}

type Launch = {
  run: string | undefined
  returning: boolean
  imported: boolean
  pause: (open: boolean) => void
  resetMetrics: (() => void) | undefined
  read: ReadState
}

export async function connect(launch: Launch | Event): Promise<Sink | undefined> {
  const params = new URLSearchParams(location.search)
  if (params.get('welcome') === 'preview') {
    if (!(launch instanceof Event)) {
      const dismiss = welcome(() => dismiss(), launch.pause)
    }
    return
  }
  if (navigator.webdriver || params.getAll('analytics').includes('off')) return
  const detected = analyticsPlatform(location.origin)
  if (!detected || detected !== import.meta.env.VITE_SWARM_PLATFORM) return
  const platform = detected
  if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return
  const isTest = testMode(localStorage, params.get('analytics'))
  const config = await fetch(endpoint + 'config', { ...requestOptions, signal: AbortSignal.timeout(5000) })
  if (!config.ok) return
  const policy = await config.json()
  if (policy.enabled !== true) return
  if (launch instanceof Event) {
    // No reliable save metadata or working UI exists yet. Do not invent a fresh opening or show a prompt.
    const choice = sharingChoice(localStorage, policy.requireConsent !== false)
    if (choice === 'explicit' || choice === 'automatic') {
      if (choice === 'automatic') localStorage.setItem(automaticKey, 'v2')
      const cause = launch instanceof PromiseRejectionEvent ? launch.reason : launch
      const kind = launch.target instanceof HTMLScriptElement ? 'load' : 'runtime'
      const properties = diagnostic(kind, 'entry', cause, assets, navigator.userAgent)
      delivery().add({ ...eventContext(platform, choice, isTest, undefined), event_id: crypto.randomUUID(),
        event_seq: 1, occurred_at: Math.round(performance.timeOrigin + launch.timeStamp), event_type: 'game_error', properties })
    }
    return
  }
  const { run, returning, imported, pause, resetMetrics, read } = launch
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
      client = session(eventContext(platform, choice, isTest, run), returning, imported, read)
      if (ready) client.accept(ready)
      if (playing !== undefined) {
        resetMetrics?.()
        client.playing(playing)
      }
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
    playing(active, reason) {
      playing = active
      client?.playing(active, reason)
    },
    stop() {
      stopSharing()
      observer.disconnect()
      window.removeEventListener('storage', sync)
      document.getElementById('analytics-settings')?.replaceChildren()
    },
  }
}
