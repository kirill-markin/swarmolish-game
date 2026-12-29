import type { Race } from '../content/races.ts'
import { projection } from '../world.ts'
import { idleGestures } from './idle.ts'

export function elite(ctx: OffscreenCanvasRenderingContext2D, parts: OffscreenCanvas, race: Race,
  art: 'veteranGuard' | 'eliteGuard', angle: number, frame: number) {
  const angel = race === 'humans' && art === 'eliteGuard'
  const knight = race === 'humans' && art === 'veteranGuard'
  const [look, lift] = idleGestures(frame)
  const stride = frame === 1 ? 1 : frame === 3 ? -1 : 0
  const thrust = frame === 4 ? -.35 : frame === 5 ? -.7 : frame === 6 ? 1 : frame === 7 ? .5 : 0
  const side = Math.cos(angle), depth = Math.sin(angle), forward = Math.abs(side)
  const u = art === 'eliteGuard' ? 96 : 0
  ctx.scale(side < 0 ? -1 : 1, 1)
  function layer(row: number, x = 0, y = 0) {
    ctx.drawImage(parts, u, row * 96, 96, 96, Math.round(x) - 48, Math.round(y) - 96, 96, 96)
  }
  if (angel) {
    const beat = stride * .11 + thrust * .07 + lift * .04
    for (const sign of [-1, 1]) {
      ctx.save()
      ctx.scale(sign, 1)
      ctx.translate(-12, -38)
      ctx.rotate(beat + sign * .07 * depth)
      layer(4, 12, 38)
      ctx.restore()
    }
  }
  for (const sign of [-1, 1]) {
    const step = sign * stride * (knight ? 4 : 3)
    const row = sign === 1 ? 1 : 2
    const down = step * depth * projection - Number(step > 0) * 2
    layer(row, step * forward, down)
    if (down > 0 || frame === 2 || frame === 5 || thrust * depth < 0) layer(row, step * forward, -1)
  }
  const bob = Number(frame === 2) + Number(angel && frame === 5)
  ctx.translate(Math.round(2 * thrust * forward), Math.round(thrust * depth - bob))
  layer(0)
  // Rotate each blade at the gauntlet. Infernal blades start below the shoulder.
  const x = knight ? 1 : angel ? 6 : art === 'eliteGuard' ? 9 : -4
  const h = knight ? 34 : angel ? 24 : art === 'eliteGuard' ? 24 : 15
  ctx.translate(x, -h)
  ctx.rotate(thrust * (race === 'humans' ? .92 : .24) + depth * .08 - lift * .11 + look * .035)
  layer(3, -x, h)
}
