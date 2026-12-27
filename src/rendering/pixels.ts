
export function pixels(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D is unavailable')
  const ctx = context
  ctx.imageSmoothingEnabled = false
  function box(x: number, y: number, width: number, height: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height))
  }
  function oval(x: number, y: number, rx: number, ry: number, color: string) {
    for (let j = -ry; j <= ry; j++) {
      const dx = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.3)) ** 2))
      box(x - dx, y + j, 2 * dx + 1, 1, color)
    }
  }
  function line(x: number, y: number, endX: number, endY: number, color: string, size: number) {
    const n = Math.max(1, Math.ceil(Math.hypot(endX - x, endY - y)))
    for (let i = 0; i <= n; i++) box(x + (endX - x) * i / n, y + (endY - y) * i / n, size, size, color)
  }
  return { canvas, ctx, box, oval, line }
}

export function random(seed: number) {
  let state = seed
  return (range: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor(state / 4294967296 * range)
  }
}
