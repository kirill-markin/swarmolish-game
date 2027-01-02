import { website } from './platforms.ts'
import type { AnalyticsEvent } from './analytics-schema.ts'
import type { gameOutbox } from './analytics-outbox.ts'

export const endpoint = website + '/analytics/'
// Preserve Origin for same-site POST validation without sending paths or query strings.
export const requestOptions = { credentials: 'omit', referrerPolicy: 'strict-origin', redirect: 'error' } as const

export function delivery(outbox?: ReturnType<typeof gameOutbox>) {
  const queue: AnalyticsEvent[] = []
  const recovered = outbox?.recovered ?? []
  let stopped = false
  let debugMarked = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending = 0

  function stop() {
    stopped = true
    clearTimeout(timer)
    queue.length = 0
    recovered.length = 0
    outbox?.clear()
  }

  function schedule() {
    if (!stopped && (queue.length || recovered.length) && timer === undefined && !pending) timer = setTimeout(() => {
      timer = undefined
      void send(nextBatch(), 1)
    }, recovered.length ? 0 : 3000)
  }

  function nextBatch() {
    // Keep an old batch separate so an expired event cannot invalidate the new opening.
    return (queue.length >= 10 || !recovered.length ? queue : recovered).splice(0, 10)
  }

  async function send(batch: AnalyticsEvent[], attempt: number) {
    if (stopped || !batch.length) return
    pending++
    try {
      const response = await fetch(endpoint + 'events', {
        ...requestOptions, method: 'POST', keepalive: true, signal: AbortSignal.timeout(8000), body: JSON.stringify(batch),
      })
      if (stopped) return
      if (response.status === 403) return stop()
      if (response.status === 429 || response.status >= 500) throw new Error('HTTP ' + response.status)
      if (!response.ok) console.warn('Rejected game events.', { status: response.status })
      outbox?.discard(batch)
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

  if (recovered.length) void send(nextBatch(), 1)
  return {
    add(event: AnalyticsEvent) {
      if (stopped) return
      outbox?.add(event)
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
      while ((queue.length || recovered.length) && pending < 3) void send(nextBatch(), 1)
    },
    stop,
  }
}
