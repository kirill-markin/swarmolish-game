export function random(seed: number) {
  let state = seed
  return (range: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor(state / 4294967296 * range)
  }
}
