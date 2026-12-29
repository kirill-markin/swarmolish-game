import type { Race } from '../content/races.ts'
import { projection } from '../world.ts'
import { idleGestures } from './idle.ts'

const columns = { fast: 0, flier: 1, legendary: 2 }

export function specialist(ctx: OffscreenCanvasRenderingContext2D, parts: OffscreenCanvas,
  art: keyof typeof columns, race: Race, angle: number, frame: number) {
  const demon = race === 'demons'
  const cos = Math.cos(angle), sin = Math.sin(angle), forward = Math.abs(cos)
  const [look, lift] = idleGestures(frame)
  const stride = frame === 1 ? 1 : frame === 3 ? -1 : 0
  const contact = frame === 5 ? -.55 : frame === 6 ? 1 : frame === 7 ? .4 : 0
  const u = columns[art] * 96
  ctx.scale(cos < 0 ? -1 : 1, 1)
  function part(row: number, dx = 0, dy = 0) {
    ctx.drawImage(parts, u, row * 96, 96, 96, Math.round(dx) - 48, Math.round(dy) - 96, 96, 96)
  }
  function hinge(row: number, x: number, height: number, turn: number) {
    ctx.save()
    ctx.translate(x, -height)
    ctx.rotate(turn)
    part(row, -x, height)
    ctx.restore()
  }

  if (art === 'flier') {
    const bank = sin * .08 + contact * .15
    const flap = demon ? stride * .26 + lift * .1 : stride * .055
    ctx.translate(Math.round(contact * forward * 3), Math.round(contact * 3 - stride * 2))
    hinge(2, 10, 23, bank - flap)
    part(3, -stride, -lift)
    part(0)
    hinge(1, -3, 23, bank + flap)
    return
  }

  const step = stride * (art === 'fast' ? 3 : 2)
  const dx = Math.round(step * forward), dy = Math.round(step * sin * projection)
  for (const sign of [-1, 1]) {
    const row = sign === 1 ? 1 : 2
    const drop = sign * dy - Number(sign * step > 0)
    part(row, sign * dx, drop)
    if (drop > 0) part(row, sign * dx)
  }
  const bob = Number(frame === 2)
  ctx.translate(Math.round(contact * forward * 2), Math.round(sin * contact * 2) - bob)
  if (art === 'fast') {
    part(0)
    if (demon) hinge(3, 11, 18, contact * .21 + sin * .05 - look * .05)
    else hinge(3, 2, 21, .46 * contact + sin * .08 - lift * .08)
  } else if (demon) {
    hinge(3, 5, 23, frame === 5 ? .23 : -.09 * contact + look * .04)
    part(0)
  } else {
    // The bell swings from the crossbar independently of its walking frame.
    hinge(3, 4, 57, -.31 * contact + stride * .09 + lift * .12 + sin * .045)
    part(0)
  }
}
