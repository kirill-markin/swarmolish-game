export function random(seed: number) {
  let state = seed
  return (range: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor(state / 4294967296 * range)
  }
}

export function mix(n: number) {
  n = Math.imul(n ^ n >>> 16, 0x7feb352d)
  n = Math.imul(n ^ n >>> 15, 0x846ca68b)
  return (n ^ n >>> 16) >>> 0
}
