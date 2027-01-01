import { lastAction } from './play-metrics.ts'
import type { Lesson } from './onboarding.ts'
import type { GameSnapshot } from './world.ts'
import type { ScreenName } from './analytics-schema.ts'
import type { track } from './analytics.ts'

// Read a live frame synchronously. Its buffers can be recycled on the next tick.
export type ReadState = () => {
  frame: GameSnapshot | undefined
  site: number
  owned: ReadonlyMap<number, unknown>
  points: number
  questTracked: boolean
  lesson: Lesson | undefined
  overview: boolean
  defeated: boolean
  victory: boolean
} | undefined

export function sampleState(read: ReadState, menu: ScreenName | undefined, playing: boolean, emit: typeof track) {
  const state = read()
  if (!state) return
  const { frame, owned, lesson, points, questTracked } = state
  const screen = state.victory ? 'victory' : menu ?? (state.defeated ? 'defeat' : !frame ? 'loading'
    : state.overview ? 'overview' : playing ? 'battle' : 'paused')
  emit('session_snapshot', { screen, lesson: lesson ?? 'none', owned: owned.size, points, questTracked, lastAction })
  if (!frame || frame.background || (frame.neighbors && frame.district === undefined)) return

  function progress(site: number, battle: GameSnapshot) {
    if (owned.has(site) || battle.awaitingRaid) return
    // The opening clearing has a scripted raid instead of a settlement alarm.
    if (!battle.wartime && (site !== 0 || battle.hp.length)) return
    const buildingsLeft = battle.hp.filter(hp => hp > 0).length
    const defendersLeft = battle.guards.filter(guard => guard.hp > 0).length
    if (buildingsLeft || defendersLeft) {
      emit('settlement_progress', { site, buildingsLeft, buildingsTotal: battle.hp.length, defendersLeft })
    }
  }

  progress(frame.district ?? state.site, frame)
  for (const { id, frame: neighbor } of frame.neighbors ?? []) progress(id, neighbor)
}
