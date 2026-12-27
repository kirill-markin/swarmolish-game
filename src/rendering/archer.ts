import { archer } from '../content/creatures.ts'
import type { pixels } from './pixels.ts'
import { tile, troopFrames } from './troop.ts'
import { gateY, wallTile } from './rampart.ts'

export const archerY = gateY + wallTile
export const arrowY = archerY + troopFrames * tile
export const arrowSize = 16
const bow = archer.attacks[0]
const release = bow.impactTick - bow.flightTicks

export function bowFrame(tick: number): number {
  if (tick < release - 6) return 4
  if (tick < release) return 5
  if (tick < release + 4) return 6
  return tick < release + 9 ? 7 : 0
}

export function paintArchers({ ctx, line, box, oval }: ReturnType<typeof pixels>, directions: number) {
  const ink = '#152035'
  for (let d = 0; d < directions; d++) {
    const angle = d * Math.PI * 2 / directions
    const dx = Math.cos(angle), dy = Math.sin(angle)
    ctx.save()
    ctx.translate(d * arrowSize + 8, arrowY + 8)
    line(-5 * dx - 1, -5 * dy - 1, 5 * dx - 1, 5 * dy - 1, ink, 3)
    line(-5 * dx, -5 * dy, 5 * dx, 5 * dy, '#ffcb55', 1)
    box(5 * dx - 1, 5 * dy - 1, 2, 2, '#fffce1')
    box(-5 * dx - 1, -5 * dy - 1, 2, 2, '#4affec')
    ctx.restore()

    for (let frame = 0; frame < troopFrames; frame++) {
      ctx.save()
      ctx.translate(d * tile + 16, archerY + frame * tile + 23)
      const inspect = frame === 8 ? 1 : frame === 9 ? 2 : 0
      const tug = frame === 10 ? 1 : frame === 11 ? 2 : 0
      const step = frame === 1 ? 2 : frame === 3 ? -2 : 0
      const y = step ? -8 : -7
      oval(0, -1, 5, 1, '#13243966')
      for (const s of [-1, 1]) {
        const foot = s * (dx * step - dy * 2)
        box(foot - 1, -3 + s * dy * step * 0.6, 3, 4, ink)
      }
      const reach = frame === 5 || frame === 6 ? 9 : 6
      const bx = reach * dx - dy * 4, by = y + dy * reach * 0.6 - inspect * 2
      function drawBow() {
        for (const s of [-1, 1]) {
          const tipX = bx - dx * 3 - s * dy * 4
          const tipY = by - dy * 2 + s * (6 - Math.abs(dy) * 3)
          const draw = frame === 5 ? 7 : 3
          line(tipX, tipY, bx - dx * draw, by - dy * draw * 0.6, '#fff1be', 1)
          line(tipX - 1, tipY - 1, bx - 1, by - 1, ink, 3)
          line(tipX, tipY, bx, by, '#ffb438', 1)
        }
        if (frame === 5) line(bx - dx * 6, by - dy * 4, bx + dx * 4, by + dy * 3, '#fffbea', 1)
      }
      if (dy < 0) drawBow()
      box(-4, y - 2, 9, 8, ink)
      box(-3, y - 1, 7, 5, '#077e83')
      box(-2, y + 1, 5, 2, '#24f5f2')
      const quiverX = -dx * (6 + tug) + dy * tug * 2, quiverY = y - 8 - tug * 2
      line(-dx * 4, y, quiverX, quiverY + 1, '#6d3a29', 3)
      box(quiverX, quiverY, 3, 3, '#ffcb55')
      ctx.save()
      ctx.translate(Math.round(dx * (inspect - tug) - dy * tug), Math.round(inspect / 2))
      oval(0, y - 5, 5, 5, ink)
      oval(0, y - 5, 4, 4, '#14b684')
      oval(-1, y - 7, 3, 1, '#7bffb5')
      line(-2, y - 8, -dx * 5, y - 10, '#0f504b', 3)
      line(-2, y - 8, -dx * 5, y - 10, '#5ff594', 1)
      if (dy > -0.5) {
        box(dx * 2 - 3, y - 6, 7, 4, ink)
        for (const eye of [-2, 1]) box(dx * 2 + eye, y - 5, 1, 2, '#ffe8af')
      }
      ctx.restore()
      if (dy >= 0) drawBow()
      ctx.restore()
    }
  }
}
