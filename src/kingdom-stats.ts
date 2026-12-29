export type Stat = 'summoned' | 'fallen' | 'hits' | 'killed' | 'destroyed'
export type Counts = Map<string, number>

export function addCount(counts: Counts, key: string, value: number) {
  counts.set(key, (counts.get(key) ?? 0) + value)
}

export function createKingdomStats(runId: string | undefined) {
  const key = 'swarmolish.stats.' + runId
  const pending: Counts = new Map()
  let timer: ReturnType<typeof setTimeout> | undefined
  let alive = 0
  let failed = false

  function totals() {
    const result: Counts = new Map()
    if (runId) {
      try {
        const saved = localStorage.getItem(key)
        if (saved) {
          const values: unknown = JSON.parse(saved)
          if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Invalid kingdom statistics')
          for (const [name, value] of Object.entries(values)) {
            if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid kingdom count ' + name)
            result.set(name, value)
          }
        }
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
      localStorage.setItem(key, JSON.stringify(Object.fromEntries(counts)))
      pending.clear()
    } catch (error) {
      console.warn('Cannot save kingdom statistics.', error)
      failed = true
    }
  }

  function schedule() {
    if (runId && !failed && timer === undefined) timer = setTimeout(flush, 5000)
  }

  return {
    totals, flush,
    get persistent() { return !!runId && !failed },
    get alive() { return alive },
    receive(changes: Counts) {
      for (const [name, value] of changes) {
        if (name === 'army') alive += value
        else addCount(pending, name, value)
      }
      schedule()
    },
    summon(name: string) {
      addCount(pending, 'summoned:' + name, 1)
      schedule()
    },
    reset() {
      clearTimeout(timer)
      pending.clear()
      try {
        if (runId) localStorage.removeItem(key)
      } catch (error) {
        console.warn('Cannot remove the previous campaign’s statistics.', error)
      }
    },
  }
}

export type KingdomStats = ReturnType<typeof createKingdomStats>
