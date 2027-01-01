import type { Point } from '../world.ts'

export function isPanKey(code: string): boolean {
  return ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(code)
}

export function panFrame(keys: ReadonlySet<string>, velocity: Point, edgeX: number, edgeY: number, time: number, last: number) {
  const dt = last ? Math.min((time - last) / 1000, .04) : 1 / 60
  const down = (arrow: string, key: string) => Number(keys.has(arrow) || keys.has(key))
  const dx = down('ArrowRight', 'KeyD') - down('ArrowLeft', 'KeyA') || edgeX
  const dy = down('ArrowDown', 'KeyS') - down('ArrowUp', 'KeyW') || edgeY
  const speed = 610 / Math.max(1, Math.hypot(dx, dy))
  const ease = 1 - Math.exp(-17 * dt)
  const x = velocity.x + (dx * speed - velocity.x) * ease
  const y = velocity.y + (dy * speed - velocity.y) * ease
  return { dt, ease, velocity: { x: Math.abs(x) < .5 ? 0 : x, y: Math.abs(y) < .5 ? 0 : y } }
}
