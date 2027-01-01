import { feedbackPlatform, platforms, website, type Platform } from '../src/platforms.ts'
import type { AnalyticsEnv } from './analytics.ts'

type Mail = { from: string, to: string, subject: string, text: string }
type Sender = { send(mail: Mail): Promise<{ messageId: string }> }
export type FeedbackEnv = {
  ANALYTICS?: AnalyticsEnv['ANALYTICS']
  FEEDBACK_LIMIT?: AnalyticsEnv['ANALYTICS_LIMIT']
  FEEDBACK_EMAIL?: Sender
}
export type Background = { waitUntil(task: Promise<void>): void }

type Feedback = {
  category: 'bug' | 'idea' | 'other'
  message: string
  email?: string
  screenshot: string
  build: string
  device: 'desktop' | 'mobile' | 'tablet'
}

const bodyLimit = 414_000
const jpeg = 'data:image/jpeg;base64,'
const emailPattern = /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)*$/i

// Bound decoded dimensions as well as transfer size before showing a submission to the owner.
function screenshotValid(value: string) {
  if (value.length > 400_000 || !value.startsWith(jpeg)) return false
  const payload = value.slice(jpeg.length)
  if (payload.length % 4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(payload)) return false
  const data = atob(payload)
  const word = (offset: number) => data.charCodeAt(offset) * 256 + data.charCodeAt(offset + 1)
  if (word(0) !== 0xffd8 || word(data.length - 2) !== 0xffd9) return false
  for (let offset = 2; offset + 4 < data.length;) {
    const marker = word(offset)
    const length = word(offset + 2)
    if (marker < 0xff00 || marker === 0xffda || length < 2 || offset + 2 + length > data.length) return false
    if (marker === 0xffc0 || marker === 0xffc2) {
      const height = word(offset + 5)
      const width = word(offset + 7)
      return length >= 11 && height > 0 && height <= 1280 && width > 0 && width <= 1280
    }
    offset += 2 + length
  }
  return false
}

function valid(value: unknown, platform: Platform): value is Feedback {
  if (!value || typeof value !== 'object') return false
  const { category, message, email, screenshot, build, device } = value as Record<string, unknown>
  return (category === 'bug' || category === 'idea' || category === 'other') &&
    typeof message === 'string' && message.length <= 2000 && !!message.trim() && !message.includes('\0') &&
    (platforms[platform].feedbackEmail
      ? typeof email === 'string' && email.length <= 254 && (!email || emailPattern.test(email))
      : email === undefined) &&
    typeof build === 'string' && /^(?:[0-9a-f]{12}|source)$/.test(build) &&
    (device === 'desktop' || device === 'mobile' || device === 'tablet') &&
    typeof screenshot === 'string' && (!screenshot || screenshotValid(screenshot))
}

async function notify(email: Sender) {
  await email.send({
    from: 'feedback@notify.swarmolish.com', to: 'kirill@kirill-markin.com',
    subject: 'New Swarmolish feedback',
    text: 'Read new feedback in the private dashboard at https://analytics.swarmolish.com/#feedback',
  })
}

async function deliver(db: NonNullable<FeedbackEnv['ANALYTICS']>, email: Sender, id: string) {
  try {
    await notify(email)
    await db.prepare('UPDATE feedback SET notified_at = ? WHERE id = ?').bind(Date.now(), id).run()
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined
    console.error('Feedback notification failed. Daily retry pending.', {
      code: typeof code === 'string' && /^E_[A-Z_]+$/.test(code) ? code : 'unknown',
    })
  }
}

// The daily job sends a single reminder for missed notifications, even after an extended outage.
export async function retryFeedback(env: FeedbackEnv) {
  const { ANALYTICS: db, FEEDBACK_EMAIL: email } = env
  if (!db || !email) return
  const cutoff = Date.now() - 300_000
  const pending = 'WHERE notified_at IS NULL AND created_at <= ?'
  if (!await db.prepare('SELECT 1 AS pending FROM feedback ' + pending + ' LIMIT 1').bind(cutoff).first('pending')) return
  await notify(email)
  await db.prepare('UPDATE feedback SET notified_at = ? ' + pending).bind(Date.now(), cutoff).run()
}

export async function feedback(request: Request, env: FeedbackEnv, context: Background) {
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' })
  const status = (code: number) => new Response(null, { status: code, headers })
  if (request.method !== 'POST' && request.method !== 'OPTIONS') {
    headers.set('Allow', 'POST, OPTIONS')
    return status(405)
  }
  const origin = request.headers.get('Origin') ?? ''
  const platform = feedbackPlatform(origin)
  if (new URL(request.url).origin !== website || !platform) return status(403)
  headers.set('Access-Control-Allow-Origin', origin)
  if (request.method === 'OPTIONS') {
    headers.set('Access-Control-Allow-Methods', 'POST')
    headers.set('Access-Control-Allow-Headers', 'Content-Type')
    headers.set('Access-Control-Max-Age', '600')
    return status(204)
  }
  const ip = request.headers.get('CF-Connecting-IP')
  if (!ip) return status(403)
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') ?? '')) return status(415)
  if (Number(request.headers.get('Content-Length')) > bodyLimit) return status(413)
  const { ANALYTICS: db, FEEDBACK_LIMIT: limiter, FEEDBACK_EMAIL: email } = env
  if (!db || !limiter) return status(503)
  try {
    if (!(await limiter.limit({ key: ip })).success) return status(429)
    const reader = request.body?.getReader()
    if (!reader) return status(400)
    const bytes = new Uint8Array(bodyLimit)
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (size + value.length > bodyLimit) {
        await reader.cancel()
        return status(413)
      }
      bytes.set(value, size)
      size += value.length
    }
    let body: unknown
    try {
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
    } catch {
      return status(400)
    }
    if (!valid(body, platform)) return status(400)
    const id = crypto.randomUUID()
    const now = Date.now()
    const { meta } = await db.prepare(`
      INSERT INTO feedback (id, created_at, category, message, email, screenshot, build, device)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM feedback WHERE created_at >= ?) < 90
    `).bind(id, now, body.category, body.message.trim(), body.email ?? '', body.screenshot, body.build, body.device,
      now - now % 86_400_000).run()
    if (!meta.changes) return status(429)
    if (email) context.waitUntil(deliver(db, email, id))
    else console.warn('Feedback stored. Configure FEEDBACK_EMAIL for notifications.')
    return status(204)
  } catch (error) {
    console.error('Feedback collection failed', { error: error instanceof Error ? error.name : 'unknown' })
    return status(503)
  }
}
