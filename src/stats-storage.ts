import type { Counts } from './battle-counts.ts'
import { readTotals } from './stat-content.ts'

const key = (runId: string) => 'swarmolish.stats.' + runId

export function loadTotals(runId: string): Counts {
  const saved = localStorage.getItem(key(runId))
  if (saved === null) return new Map()
  const values: unknown = JSON.parse(saved)
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Invalid kingdom statistics')
  return readTotals(Object.entries(values))
}

export function saveTotals(runId: string, totals: Counts) {
  localStorage.setItem(key(runId), JSON.stringify(Object.fromEntries(totals)))
}

export function removeTotals(runId: string) {
  localStorage.removeItem(key(runId))
}
