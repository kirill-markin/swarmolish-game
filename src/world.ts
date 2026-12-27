export const stepMs = 1000 / 30
export const radius = 4.5
export const towerRadius = 43
export const projection = 0.72
export const stride = 5
export const swingTicks = 23

export type Point = { x: number, y: number }
export type Brush = Point & { type: 'down' | 'move' | 'up' }
type Recycle = { type: 'recycle', buffer: ArrayBuffer }
export type Command = Brush | { type: 'stop' | 'reset' } | Recycle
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

// World coordinates are relative to the center of the map, before projection.
export type Building = Readonly<Point & { maxHp: number }>
export type Level = Readonly<{
  seed: number
  version: number
  number: number
  width: number
  height: number
  buildings: readonly Building[]
}>

export type GameCommand = Brush | { type: 'stop' } | Recycle | { type: 'load', sessionId: number, level: Level }
export type GameSnapshot = Snapshot & {
  sessionId: number
  // In level order, including zeroes for destroyed keeps.
  hp: readonly number[]
}

// Logical pixels above the playable ground for the roof and health bar.
export const keepOverhang = 40

export function levelViewport(width: number, height: number, level: Level): View {
  const compact = width <= 680 || height <= 480
  const top = Math.min(height / 4, compact ? 72 : 120)
  const bottom = Math.min(height / 4, height * 0.05 + (compact ? 50 : 72))
  const scale = Math.min(width / level.width, (height - top - bottom) / (level.height * projection + keepOverhang))
  const w = 2 * Math.ceil(width / scale / 2)
  const h = Math.ceil(height / scale)
  return { w, h, cx: w / 2, cy: Math.round((h + (top - bottom) * h / height + keepOverhang) / 2) }
}
