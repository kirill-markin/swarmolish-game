export type Pose = { width: number, height: number, changes: Uint32Array }

// Keep a tile-local pixel index in the low 24 bits and the number of extra
// identical pixels in the high byte. Only visible poses expand into canvases.
export function sparsePose(size: number) {
  let l = size, t = size, r = 0, b = 0, last = -2
  const changes: number[] = []
  function pixel(x: number, y: number, color: number) {
    const k = y * size + x, run = changes.length - 2
    if (last === k - 1 && changes[run + 1] === color && (changes[run] >>> 24) < 255)
      changes[run] += 1 << 24
    else changes.push(k, color)
    last = k
    l = Math.min(l, x)
    r = Math.max(r, x)
    t = Math.min(t, y)
    b = Math.max(b, y)
  }

  function crop() {
    if (!changes.length) return
    // Composited canvas origins snap before camera magnification.
    l -= l % 4
    t -= t % 4
    const width = r - l + 1
    for (let i = 0; i < changes.length; i += 2) {
      const k = changes[i] & 0xffffff
      const offset = (Math.floor(k / size) - t) * width + k % size - l
      changes[i] = (changes[i] & 0xff000000) | offset
    }
    return { x: l, y: t, pose: { width, height: b - t + 1, changes: new Uint32Array(changes) } }
  }
  return { pixel, crop }
}

export function paintPose(data: Uint32Array, changes: Uint32Array) {
  for (let i = 0; i < changes.length; i += 2) {
    const start = changes[i] & 0xffffff, extra = changes[i] >>> 24
    if (extra) data.fill(changes[i + 1], start, start + extra + 1)
    else data[start] = changes[i + 1]
  }
}
