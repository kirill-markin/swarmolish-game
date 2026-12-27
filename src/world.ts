export const stepMs = 1000 / 30
export const radius = 4.5
export const towerRadius = 43
export const projection = 0.72
export const stride = 5
export const swingTicks = 23

export type Point = { x: number, y: number }
export type Brush = Point & { type: 'down' | 'move' | 'up' }
export type Command = Brush | { type: 'stop' | 'reset' } | { type: 'recycle', buffer: ArrayBuffer }
export type Snapshot = {
  tick: number
  hits: number
  count: number
  // Per soldier: x, y, facing angle, run phase, attack tick (-1 while out of range).
  data: Float32Array<ArrayBuffer>
}

export function viewport(width: number, height: number) {
  const scale = Math.min(width / 284, height / 248, Math.max(1, Math.sqrt(width * height / 240000)))
  const w = Math.round(width / scale)
  const h = Math.round(height / scale)
  return { w, h, cx: Math.round(w / 2), cy: Math.round(h / 2) + 27 }
}
export type View = ReturnType<typeof viewport>
