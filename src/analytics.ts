import type { AnalyticsEvent, PauseReason, TrackArgs } from './analytics-schema.ts'

export type Fact = Pick<AnalyticsEvent, 'event_type' | 'properties' | 'occurred_at'>
export type Sink = { accept(fact: Fact): void, playing(active: boolean, reason?: PauseReason): void, stop(): void }

let backlog: Fact[] = []
let sink: Sink | undefined
let active = false
let stopped = false
let load: (() => void) | undefined

export function track(...[event_type, properties]: TrackArgs) {
  if (import.meta.env?.VITE_SWARM_ANALYTICS !== 'true' || stopped) return
  const fact = { event_type, properties, occurred_at: Date.now() }
  if (sink) sink.accept(fact)
  // Reserve one extra place for a Debug marker during a slow startup.
  else if (backlog.length < 32 || (backlog.length === 32 && event_type.startsWith('debug_'))) backlog.push(fact)
  if (event_type === 'game_ready' || event_type === 'game_error') load?.()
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

export function startAnalytics(run: string | undefined, returning: boolean, imported: boolean, faction: import('./content/races.ts').Race,
  pause: (open: boolean) => void, resetMetrics: (() => void) | undefined, read: import('./analytics-state.ts').ReadState) {
  if (import.meta.env.VITE_SWARM_ANALYTICS !== 'true') return disableAnalytics()
  const runtime = () => track('game_error', { kind: 'runtime' })
  window.addEventListener('error', runtime)
  window.addEventListener('unhandledrejection', runtime)
  load = () => {
    load = undefined
    setTimeout(async () => {
      if (stopped) return
      try {
        const { connect } = await import('./analytics-client.ts')
        const client = await connect(run, returning, imported, faction, pause, resetMetrics, read)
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
  // Also count slow or stalled launches that never get a first frame.
  setTimeout(() => load?.(), 10000)
}
