import { isVictory, type GameSnapshot } from './world.ts'
import type { KingdomStats } from './kingdom-stats.ts'

type SnapshotHandler = (data: GameSnapshot) => void

type Handlers = {
  session: () => number
  hold: SnapshotHandler
  present: SnapshotHandler
  lessons: (data: GameSnapshot, erased: number) => void
  record: SnapshotHandler
  victory: () => void
}

export function battleSnapshots(stats: KingdomStats, { session, hold, present, lessons, record, victory }: Handlers) {
  let latest: GameSnapshot | undefined
  let held: (() => void)[] | undefined

  function afterInspection(apply: () => void) {
    if (held) held.push(apply)
    else apply()
  }

  function receive(data: GameSnapshot) {
    // The worker clears progress deltas after posting. Only presentation can wait for zoom-out.
    if (held) hold(data)
    if (data.changes) stats.receive(data.changes)
    afterInspection(() => present(data))
    if (data.sessionId !== session()) return
    const last = latest
    latest = data
    const sameBattle = last?.sessionId === data.sessionId && last.district === data.district
    lessons(data, sameBattle ? data.erasedByBrush - last.erasedByBrush : 0)
    if (data.neighbors) record(data)
    else if (isVictory(data)) victory()
  }

  function freeze() {
    const pending: (() => void)[] = []
    held = pending
    return () => {
      // A capture can refresh the map and reevaluate the worker pause during the drain.
      for (const apply of pending) apply()
      held = undefined
    }
  }

  return { receive, freeze, afterInspection, get frozen() { return !!held } }
}
