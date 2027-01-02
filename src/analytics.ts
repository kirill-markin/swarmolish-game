import type { AnalyticsEvent, GameErrorKind, GraphicsStartup, PauseReason, TrackArgs } from './analytics-schema.ts'

declare global {
  interface Window { swarmEntry?: AbortController }
}

export type Fact = Pick<AnalyticsEvent, 'event_type' | 'properties' | 'occurred_at'>
type Failure = { event_type: 'game_error', properties: { kind: GameErrorKind }, cause: unknown, occurred_at: number }
export type Observation = Fact | Failure
export type Sink = { accept(fact: Observation): void, playing(active: boolean, reason?: PauseReason): void, stop(): void }

let backlog: Observation[] = []
let sink: Sink | undefined
let active = false
let stopped = false
let load: (() => void) | undefined

function urgent(fact: Observation) {
  return fact.event_type === 'game_error' || fact.event_type === 'graphics_startup'
}

function observe(fact: Observation) {
  if (sink) sink.accept(fact)
  // Reserve space for the first failure and Debug marker during a slow startup.
  else if (backlog.length < 32 || ((urgent(fact) || fact.event_type.startsWith('debug_'))
    && !backlog.some(item => item.event_type === fact.event_type))) backlog.push(fact)
  if (fact.event_type === 'game_ready' || urgent(fact)) load?.()
}

export function track(...[event_type, properties]: TrackArgs) {
  if (import.meta.env?.VITE_SWARM_ANALYTICS === 'true' && !stopped) observe({ event_type, properties, occurred_at: Date.now() })
}

export function trackGraphics(code: GraphicsStartup['code'], outcome: GraphicsStartup['outcome']) {
  track('graphics_startup', { code, outcome })
}

export function trackFailure(kind: GameErrorKind, cause: unknown) {
  if (import.meta.env?.VITE_SWARM_ANALYTICS === 'true' && !stopped) {
    observe({ event_type: 'game_error', properties: { kind }, cause, occurred_at: Date.now() })
  }
}

export function setPlaying(next: boolean, reason?: PauseReason) {
  active = next
  sink?.playing(next, reason)
}

function disableAnalytics() {
  stopped = true
  backlog = []
  sink?.stop()
  sink = undefined
}

export function startAnalytics(run: string | undefined, returning: boolean, imported: boolean,
  pause: (open: boolean) => void, resetMetrics: (() => void) | undefined, read: import('./analytics-state.ts').ReadState) {
  if (import.meta.env.VITE_SWARM_ANALYTICS !== 'true') return disableAnalytics()
  window.swarmEntry?.abort()
  window.addEventListener('error', event => trackFailure('runtime', event))
  window.addEventListener('unhandledrejection', event => trackFailure('runtime', event.reason))
  load = () => {
    load = undefined
    setTimeout(async () => {
      if (stopped) return
      try {
        const { connect } = await import('./analytics-client.ts')
        const client = await connect({ run, returning, imported, pause, resetMetrics, read })
        if (!client || stopped) {
          client?.stop()
          return disableAnalytics()
        }
        sink = client
        backlog.forEach(client.accept)
        backlog = []
        client.playing(active)
      } catch (error) {
        console.warn('Game analytics unavailable.', error)
        disableAnalytics()
      }
    })
  }
  if (backlog.some(urgent)) load()
  // Also count slow or stalled launches that never get a first frame.
  setTimeout(() => load?.(), 10000)
}
