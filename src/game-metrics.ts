import { addCount, type Counts } from './battle-counts.ts'

// Only deltas from this page belong here. The saved kingdom can span many sessions.
export function createGameMetrics(track: typeof import('./analytics.ts').track, setPlaying: (playing: boolean) => void) {
  const counts: Counts = new Map()
  let drawn = false
  let destroyed = false
  let active: boolean | undefined
  let start: number | undefined
  let elapsedMs = 0
  let frames = 0

  function flush() {
    if (!counts.size) return
    const entries = [...counts]
    for (let i = 0; i < entries.length; i += 12) {
      track('combat_totals', { counts: Object.fromEntries(entries.slice(i, i + 12)) })
    }
    counts.clear()
  }

  function observe(key: string, value: number) {
    addCount(counts, key, value)
    if (!drawn && key.startsWith('summoned:')) {
      drawn = true
      track('army_drawn', {})
    }
    if (!destroyed && key.startsWith('destroyed:')) {
      destroyed = true
      track('building_destroyed', {})
    }
  }

  function playing(next: boolean) {
    if (active === next) return
    active = next
    if (!next) sample()
    setPlaying(next)
  }

  function ready(paused: boolean) {
    if (active === undefined) track('game_ready', { loadMs: Math.round(performance.now()) })
    playing(!paused)
  }

  function sample() {
    flush()
    if (elapsedMs >= 5000) track('performance_sample', { frames, elapsedMs, fps: Math.round(frames * 1000 / elapsedMs) })
    resetFrames()
  }

  function resetFrames() {
    start = undefined
    frames = 0
    elapsedMs = 0
  }

  function reset() {
    counts.clear()
    drawn = false
    destroyed = false
    resetFrames()
  }

  function frame(time: number) {
    if (!active) return
    if (start === undefined) start = time
    else frames++
    elapsedMs = Math.round(time - start)
    if (elapsedMs >= 30_000) sample()
  }

  return { observe, ready, playing, frame, flush, reset }
}
