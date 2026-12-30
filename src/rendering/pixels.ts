export function pixels(w: number, h: number) {
  const canvas = new OffscreenCanvas(w, h)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D is unavailable')
  return { canvas, ctx: context, ...brushes(context) }
}

export function brushes(ctx: OffscreenCanvasRenderingContext2D) {
  return scaledBrushes(ctx, 1)
}

export function scaledBrushes(ctx: OffscreenCanvasRenderingContext2D, scale: number) {
  ctx.imageSmoothingEnabled = false
  const snap = (value: number) => Math.round(value * scale) / scale
  function box(x: number, y: number, width: number, height: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(snap(x), snap(y), snap(width), snap(height))
  }
  function oval(x: number, y: number, rx: number, ry: number, color: string) {
    for (let j = -ry; j <= ry; j += 1 / scale) {
      const dx = snap(rx * Math.sqrt(1 - (j / (ry + 0.3 / scale)) ** 2))
      box(x - dx, y + j, 2 * dx + 1 / scale, 1 / scale, color)
    }
  }
  function line(x: number, y: number, endX: number, endY: number, color: string, size: number) {
    const n = Math.max(1, Math.ceil(scale * Math.hypot(endX - x, endY - y)))
    for (let i = 0; i <= n; i++) box(x + (endX - x) * i / n, y + (endY - y) * i / n, size, size, color)
  }
  return { box, oval, line, scale }
}

export { random } from '../random.ts'
