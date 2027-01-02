import { automaticKey, choiceKey, pendingKeys, permission, playerKey, testMode, withTabStorage } from './analytics-consent.ts'
import { endpoint, requestOptions } from './analytics-delivery.ts'
import type { EventContext } from './analytics-schema.ts'
import { device } from './device.ts'
import { analyticsPlatform, type AnalyticsPlatform } from './platforms.ts'

const campaignKey = 'swarmolish.analyticsCampaign'
export const playKey = 'swarmolish.playClick'
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/

export async function access(params: URLSearchParams) {
  if (navigator.webdriver || params.getAll('analytics').includes('off') || params.get('welcome') === 'preview') return
  const platform = analyticsPlatform(location.origin)
  if (!platform || platform !== import.meta.env.VITE_SWARM_PLATFORM) return
  if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return
  const isTest = testMode(localStorage, params.get('analytics'))
  const config = await fetch(endpoint + 'config', { ...requestOptions, signal: AbortSignal.timeout(5000) })
  if (!config.ok) return
  const policy = await config.json()
  if (policy.enabled === true) return { platform, isTest, requireConsent: policy.requireConsent !== false }
}

export function setSharing(enabled: boolean) {
  localStorage.setItem(choiceKey, enabled ? permission : 'no')
  if (enabled) return
  localStorage.removeItem(playerKey)
  localStorage.removeItem(campaignKey)
  localStorage.removeItem(automaticKey)
  withTabStorage(storage => {
    for (const key of pendingKeys(storage)) storage.removeItem(key)
    if (import.meta.env.VITE_SWARM_PLATFORM === 'website') storage.removeItem(playKey)
  })
}

export function eventContext(platform: AnalyticsPlatform, collection_mode: EventContext['collection_mode'], is_test: boolean,
  run: string | undefined, source: string): EventContext {
  if (collection_mode === 'automatic') localStorage.setItem(automaticKey, 'v2')
  const stored = localStorage.getItem(playerKey)
  const player_id = stored && uuid.test(stored) ? stored : crypto.randomUUID()
  if (stored !== player_id) localStorage.setItem(playerKey, player_id)
  // Website pages and early failures must never replace a saved campaign's ID.
  const [previous, id] = (localStorage.getItem(campaignKey) ?? '').split(':')
  const campaign_id = run && previous === run && uuid.test(id)
    ? id : crypto.randomUUID()
  if (run && id !== campaign_id) localStorage.setItem(campaignKey, run + ':' + campaign_id)
  return {
    player_id, platform, campaign_id, session_id: crypto.randomUUID(), schema_version: 13, collection_mode, is_test,
    is_debug: document.getElementById('debug')?.hidden === false,
    game_version: import.meta.env.VITE_SWARM_VERSION, source, device: device(),
  }
}

// A click belongs only to the next same-tab navigation. Never put its ID in a URL.
export function takePlayClick(storage: Pick<Storage, 'getItem' | 'removeItem'>, navigation: string | undefined, now: number) {
  const value = storage.getItem(playKey)
  if (!value) return ''
  storage.removeItem(playKey)
  const [time, id] = value.split(':')
  const delay = now - Number(time)
  return navigation === 'navigate' && delay >= 0 && delay < 60_000 && uuid.test(id) ? id : ''
}
