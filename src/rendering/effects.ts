import { bombard } from '../content/bombard.ts'
import type { Attack } from '../content/creatures.ts'
import { powerImpactTicks, projection } from '../world.ts'
import { castleY } from './troop.ts'
import type { pixels } from './pixels.ts'

type Brush = ReturnType<typeof pixels>

export const deathFrames = 6
const firstRadius = 24
const lastRadius = bombard.blastRadius
export const ring = { v: castleY + 4 * 152 + 112, width: 80, height: 60, rows: lastRadius - firstRadius + 1 }

export function ringRow(radius: number) {
  if (!Number.isInteger(radius) || radius < firstRadius || radius > lastRadius) {
    throw new RangeError(`Strike radius ${radius} is outside the sprite atlas`)
  }
  return ring.v + (radius - firstRadius) * ring.height
}

export function ringFrame(tick: number, attack: Pick<Attack, 'impactTick'>) {
  const age = tick - attack.impactTick
  if (tick < 0 || age >= powerImpactTicks.forwardCircle) return -1
  return age < 0 ? Math.floor(3 * tick / attack.impactTick) : 3 + Math.floor(age / 2)
}

function strike({ ctx, box, line, scale }: Brush, r: number, frame: number) {
  const fill = ['#fa402326', '#ff53263d', '#ff411d55', '#ffffa57a', '#ffbe3930', '#ffce450d'][frame]
  const rim = ['#ff6a32', '#ff9c27', '#ffed81', '#ffffea', '#ffed81', '#ffdf8899'][frame]
  const ry = Math.round(r * projection * scale) / scale
  const snap = (x: number) => Math.round(x * scale) / scale
  for (let y = -ry; y <= ry; y += 1 / scale) {
    const x = snap(r * Math.sqrt(1 - (y / (ry + 0.2 / scale)) ** 2))
    const inner = snap((r - 3) * Math.sqrt(Math.max(0, 1 - (y / (ry - 2)) ** 2)))
    box(-x, y, x * 2 + 1 / scale, 1 / scale, frame < 3 ? '#9a1638' : '#f37b2880')
    box(1 - x, y, x * 2 - 2 + 1 / scale, 1 / scale, rim)
    if (inner > 0) {
      // The crowd must stay visible inside the warning.
      ctx.clearRect(-inner, y, 2 * inner + 1 / scale, 1 / scale)
      box(-inner, y, 2 * inner + 1 / scale, 1 / scale, fill)
    }
  }
  if (frame < 3) return
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6
    const dx = Math.cos(a), dy = Math.sin(a) * projection
    const length = (6 - frame) * (i % 2 ? 3 : 6)
    line((r - length) * dx, (r - length) * dy, r * dx, r * dy, rim, 2)
  }
}

export function paintRings(brush: Brush) {
  const { ctx } = brush
  for (let r = firstRadius; r <= lastRadius; r++) {
    for (let frame = 0; frame < 6; frame++) {
      ctx.save()
      ctx.translate((frame + 0.5) * ring.width, ringRow(r) + ring.height / 2)
      strike(brush, r, frame)
      ctx.restore()
    }
  }
}
