import type { Sigil } from './magic-tiles.ts'

// The renderer can start streaming a short-lived cast while the pointer is still down.
export let aimedSpell: Sigil | undefined

export function prepareSpell(kind: Sigil, signal: AbortSignal) {
  aimedSpell = kind
  signal.addEventListener('abort', () => { aimedSpell = undefined }, { once: true })
}
