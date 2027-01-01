import { wizardStopLimit, wizardUnreachable } from '../locale/en/map.ts'
import type { Point } from '../world.ts'

const limit = 32
type Outcome = 'accepted' | 'added' | 'replaced' | 'reached' | 'cancelled' | 'unreachable' | 'limit'

export function createWizardJourney(current: () => Point, route: (from: Point, to: Point) => Promise<Point[]>,
  changed: () => void, notice: (message: string) => void, observe: (outcome: Outcome) => void) {
  // The SVG trail runs backwards so its dashes stay anchored as the wizard walks.
  let path: Point[] = []
  const stops: Point[] = []
  let pending: Point[] = []
  let replacing = false

  // The worker supersedes an unfinished search on the next request. Only replacements
  // can interrupt a search. Each extension starts at the actual landing, which can differ from the drop.
  async function plan(queue: Point[]) {
    while (queue.length) {
      const from = replacing ? current() : stops.at(-1) ?? current()
      let leg: Point[]
      try {
        leg = await route(from, queue[0])
      } catch (error) {
        if (queue !== pending) return
        queue.length = 0
        replacing = false
        changed()
        throw error
      }
      if (queue !== pending) return
      const end = leg.at(-1)
      if (!end) {
        queue.length = 0
        replacing = false
        observe('unreachable')
        notice(wizardUnreachable)
        changed()
        return
      }
      const outcome = replacing ? stops.length ? 'replaced' : 'accepted' : 'added'
      if (replacing) {
        path = []
        stops.length = 0
        replacing = false
      }
      queue.shift()
      stops.push(end)
      path = leg.toReversed().concat(path)
      observe(outcome)
      changed()
    }
  }

  return {
    get goal() { return pending.at(-1) ?? stops.at(-1) },
    get path(): readonly Point[] { return path },
    get stops(): readonly Point[] { return stops },
    get walking() { return !replacing && path.length > 0 },
    replace(to: Point) {
      replacing = true
      pending = [to]
      return plan(pending)
    },
    async append(to: Point) {
      if (pending.length + (replacing ? 0 : stops.length) >= limit) {
        observe('limit')
        notice(wizardStopLimit(limit))
        return
      }
      if (pending.push(to) === 1) await plan(pending)
    },
    reachVertex() {
      if (!stops.length || path.pop() !== stops[0]) return false
      stops.shift()
      observe('reached')
      return true
    },
    clear() {
      if (stops.length || pending.length) observe('cancelled')
      pending = []
      replacing = false
      path = []
      stops.length = 0
    },
  }
}
