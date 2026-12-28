const settle = 18
const cycle = 300
const jitter = 60
const duration = 15

function mix(value: number): number {
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d)
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b)
  return (value ^ (value >>> 16)) >>> 0
}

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
  const peak = elapsed >= 4 && elapsed < 11
  return 1 + (choice >>> 31) * 2 + Number(peak)
}

// Each gesture has a preparation pose and a peak pose.
export function idleGestures(frame: number): readonly [number, number] {
  return [frame === 8 ? 1 : frame === 9 ? 2 : 0, frame === 10 ? 1 : frame === 11 ? 2 : 0]
}
