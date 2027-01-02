import { website } from './platforms.ts'
import type { AnalyticsEvent } from './analytics-schema.ts'

export const endpoint = website + '/analytics/'
// Preserve Origin for same-site POST validation without sending paths or query strings.
export const requestOptions = { credentials: 'omit', referrerPolicy: 'strict-origin', redirect: 'error' } as const

export function delivery() {
  const queue: AnalyticsEvent[] = []
  let stopped = false
  let debugMarked = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending = 0

  function stop() {
    stopped = true
    clearTimeout(timer)
    queue.length = 0
  }

  function schedule() {
    if (!stopped && queue.length && timer === undefined && !pending) timer = setTimeout(() => {
      timer = undefined
      void send(queue.splice(0, 10), 1)
    }, 3000)
  }

  async function send(batch: AnalyticsEvent[], attempt: number) {
    if (stopped || !batch.length) return
    pending++
    try {
      const response = await fetch(endpoint + 'events', {
        ...requestOptions, method: 'POST', keepalive: true, signal: AbortSignal.timeout(8000), body: JSON.stringify(batch),
      })
      if (response.status === 403) return stop()
      if (response.status === 429 || response.status >= 500) throw new Error('HTTP ' + response.status)
      if (!response.ok) console.warn('Rejected game events.', { status: response.status })
    } catch (error) {
      console.warn('Cannot send game events.', { attempt, error })
      if (!stopped && attempt < 3) {
        setTimeout(() => {
          pending--
          void send(batch, attempt + 1)
        }, attempt * 10000)
        return
      }
    }
    pending--
    schedule()
  }

  return {
    add(event: AnalyticsEvent) {
      if (stopped) return
      // Capture bursts can fill the queue before a chapter milestone, victory or first Debug marker.
      const firstDebug = !debugMarked && 'is_debug' in event && event.is_debug
      if (firstDebug || event.event_type === 'game_error' || event.event_type === 'campaign_completed'
        || event.event_type === 'graphics_startup' && pending < 3
        || event.event_type === 'quest_completed' && queue.length >= 10) {
        if (firstDebug) debugMarked = true
        void send([...queue.splice(0, 9), event], 1)
        return
      }
      if (queue.length >= 64) return
      queue.push(event)
      schedule()
    },
    drain() {
      // Navigation cannot wait for an in-flight batch or its retry.
      clearTimeout(timer)
      timer = undefined
      while (queue.length && pending < 3) void send(queue.splice(0, 10), 1)
    },
    stop,
  }
}
