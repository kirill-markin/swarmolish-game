import { mix } from '../generation/campaign-base.ts'

const settle = 8
const cycle = 100
const jitter = 26
const duration = 15

// Ground coordinates survive roster compaction. Each unit has its own cycle
// boundary, with a fresh start offset and gesture inside every cycle.
export function idlePose(x: number, y: number, ticks: number): number {
  const age = ticks - settle
  if (age < 0) return 0
  const seed = mix(Math.imul(Math.round(x * 16), 73856093) + Math.imul(Math.round(y * 16), 19349663))
  const local = age + seed % cycle
  const phase = local % cycle
  const earliest = cycle / 2 - jitter
  if (phase < earliest || phase >= earliest + 2 * jitter + duration) return 0
  const choice = mix(seed ^ Math.imul(1 + Math.floor(local / cycle), 0x9e3779b9))
  const elapsed = phase - earliest - choice % (2 * jitter + 1)
  if (elapsed < 0 || elapsed >= duration || elapsed > age) return 0
  // Shift weight briefly, pass through neutral, then settle on the other foot.
  if (elapsed < 4) return 1 + (choice >>> 31)
  return elapsed < 7 ? 0 : 2 - (choice >>> 31)
}
