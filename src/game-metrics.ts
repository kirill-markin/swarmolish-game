import { noteAction } from './play-metrics.ts'
import type { BrushResult } from './brush-metrics.ts'
import type { Lesson } from './onboarding.ts'
import type { PauseReason, TrackArgs } from './analytics-schema.ts'
import { addCount, type Counts } from './battle-counts.ts'

// Only deltas from this page belong here. The saved kingdom can span many sessions.
export function createGameMetrics(track: typeof import('./analytics.ts').track, setPlaying: typeof import('./analytics.ts').setPlaying) {
  const counts: Counts = new Map()
  let generation = 0
  let strokes: Extract<TrackArgs, ['brush_totals', object]>[1] | undefined
  function brush(result: BrushResult) {
    noteAction('draw')
    strokes ??= { attempts: 0, durationMs: 0, summoned: 0, empty: 0, range: 0, cap: 0, cooldown: 0 }
    strokes.attempts++
    strokes.durationMs += result.durationMs
    strokes.summoned += result.summoned
    if (!result.summoned) strokes.empty++
    if (result.range) strokes.range++
    if (result.cap) strokes.cap++
    if (result.cooldown) strokes.cooldown++
    if (active === false) flush()
  }

  let erased = 0
  let lesson: Lesson | undefined
  let drawn = false
  let destroyed = false
  let active: boolean | undefined
  let previous: number | undefined
  let elapsed = 0
  let frames = 0
  let slowFrames = 0
  let longest = 0

  function showLesson(next: Lesson | undefined) {
    if (lesson === next) return
    lesson = next
    if (lesson) track('lesson_started', { lesson })
  }

  function flush() {
    if (strokes) {
      track('brush_totals', strokes)
      strokes = undefined
    }
    if (erased) {
      track('troops_erased', { count: erased })
      erased = 0
    }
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

  function playing(next: boolean, reason?: PauseReason) {
    if (active === next) return
    active = next
    if (!next) sample()
    setPlaying(next, reason)
  }

  function ready(paused: boolean) {
    if (active === undefined) track('game_ready', { loadMs: Math.round(performance.now()) })
    playing(!paused)
  }

  function sample() {
    flush()
    const elapsedMs = Math.round(elapsed)
    if (elapsedMs) track('performance_sample', {
      frames, elapsedMs, fps: Math.round(frames * 1000 / elapsedMs), slowFrames, maxFrameMs: Math.round(longest),
    })
    resetFrames()
  }

  function resetFrames() {
    previous = undefined
    frames = slowFrames = longest = elapsed = 0
  }

  function reset() {
    generation++
    strokes = undefined
    erased = 0
    if (lesson) track('lesson_started', { lesson })
    counts.clear()
    drawn = false
    destroyed = false
    resetFrames()
  }

  function frame(time: number) {
    if (!active) return
    if (previous !== undefined) {
      const gap = time - previous
      frames++
      elapsed += gap
      if (gap > 50) slowFrames++
      longest = Math.max(longest, gap)
      if (elapsed >= 30_000) sample()
    }
    previous = time
  }

  return {
    observe, ready, playing, frame, flush, reset, showLesson, brush,
    get generation() { return generation },
    erase(count: number) {
      noteAction('erase')
      erased += count
    },
  }
}
