import { website, type AnalyticsPlatform } from './platforms.ts'

export function attribution(platform: AnalyticsPlatform, params: URLSearchParams, referrer: string) {
  function tag(name: string) {
    const value = params.get('utm_' + name)?.toLowerCase()
    return value && /^[a-z0-9_-]{1,40}$/.test(value) ? value : ''
  }
  function source() {
    const value = tag('source')
    if (/^[a-z][a-z0-9_-]{0,31}$/.test(value)) return value
    if (platform === 'itch') return 'itch'
    if (!referrer) return 'direct'
    const url = new URL(referrer)
    if (url.origin === website) return 'direct'
    const host = url.hostname
    return ['reddit', 'discord', 'youtube', 'tiktok', 'google', 'bing', 'facebook', 'x', 'itch']
      .find(site => host === site + '.com' || host.endsWith('.' + site + '.com') || host === site + '.io') ?? 'other'
  }
  return { source: source(), medium: tag('medium'), campaign: tag('campaign'), content: tag('content') }
}

// A game launched from an internal link otherwise sees only our own host as its referrer.
export function websiteParams(params: URLSearchParams, tags: ReturnType<typeof attribution>) {
  const next = new URLSearchParams()
  const analytics = params.getAll('analytics').includes('off') ? 'off' : params.get('analytics')
  if (analytics === 'off' || analytics === 'test' || analytics === 'normal') next.set('analytics', analytics)
  if (params.get('welcome') === 'preview') next.set('welcome', 'preview')
  for (const [name, value] of Object.entries(tags)) {
    if (value && !(name === 'source' && value === 'direct')) next.set('utm_' + name, value)
  }
  return next
}
