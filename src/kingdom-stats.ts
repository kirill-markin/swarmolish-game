import { addCount, type Counts } from './battle-counts.ts'
import type { UnitContentId } from './content/units.ts'
import { loadTotals, removeTotals, saveTotals } from './stats-storage.ts'

export type { Counts } from './battle-counts.ts'

export function createKingdomStats(runId: string | undefined, observe?: (key: string, value: number) => void) {
  const pending: Counts = new Map()
  let timer: ReturnType<typeof setTimeout> | undefined
  let alive = 0
  let failed = false

  function totals() {
    let result: Counts = new Map()
    if (runId) {
      try {
        result = loadTotals(runId)
      } catch (error) {
        console.warn('Cannot load kingdom statistics.', error)
        failed = true
      }
    }
    for (const [name, value] of pending) addCount(result, name, value)
    return result
  }

  function flush() {
    clearTimeout(timer)
    timer = undefined
    if (!pending.size || !runId || failed) return
    const counts = totals()
    if (failed) return
    try {
      saveTotals(runId, counts)
      pending.clear()
    } catch (error) {
      console.warn('Cannot save kingdom statistics.', error)
      failed = true
    }
  }

  function schedule() {
    if (runId && !failed && timer === undefined) timer = setTimeout(flush, 5000)
  }

  function record(name: string, value: number) {
    addCount(pending, name, value)
    observe?.(name, value)
  }

  return {
    totals, flush,
    get persistent() { return !!runId && !failed },
    get alive() { return alive },
    receive(changes: Counts) {
      for (const [name, value] of changes) {
        if (name === 'army') alive += value
        else record(name, value)
      }
      schedule()
    },
    summon(id: UnitContentId) {
      record('summoned:' + id, 1)
      schedule()
    },
    reset() {
      clearTimeout(timer)
      pending.clear()
      try {
        if (runId) removeTotals(runId)
      } catch (error) {
        console.warn('Cannot remove the previous campaign’s statistics.', error)
      }
    },
  }
}

export type KingdomStats = ReturnType<typeof createKingdomStats>
