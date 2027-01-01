import { analytics, expireAnalytics, type AnalyticsEnv } from './analytics.ts'
import { archiveAsset } from './asset.ts'
import { feedback, retryFeedback, type Background, type FeedbackEnv } from './feedback.ts'

type Env = AnalyticsEnv & FeedbackEnv

function failure(status: number): Response {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (status === 405) headers.set('Allow', 'GET, HEAD')
  return new Response(null, { status, headers })
}

export default {
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await Promise.all([expireAnalytics(env), retryFeedback(env)])
  },
  async fetch(request: Request, env: Env, context: Background): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === '/feedback') return feedback(request, env, context)
    if (pathname === '/analytics/config' || pathname === '/analytics/events') return analytics(request, env)
    if (!pathname.startsWith('/assets/')) return failure(404)
    const asset = archiveAsset(pathname.slice('/assets/'.length))
    if (!asset) return failure(404)
    const { method } = request
    if (method !== 'GET' && method !== 'HEAD') return failure(405)

    const options = { method, redirect: 'manual', cf: { cacheTtlByStatus: { '300-599': -1 } } } as const
    const response = await fetch('https://assets.swarmolish.com/' + asset.key, options)
    const type = response.headers.get('Content-Type')?.split(';')[0]
    if (response.status !== 200 || type !== asset.type) {
      await response.body?.cancel()
      if (response.status === 404) return failure(404)
      console.error('Cannot serve archived asset', { pathname, status: response.status, type })
      return failure(502)
    }
    return new Response(response.body, {
      headers: {
        'Content-Type': asset.type,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  },
}
