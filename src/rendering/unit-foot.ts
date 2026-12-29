import type { Race } from '../content/races.ts'
import type { UnitArt } from '../content/units.ts'
import { projection } from '../world.ts'
import { idleGestures } from './idle.ts'
import { figureColumn } from './portrait-size.ts'

export type FootArt = Exclude<UnitArt, 'fast' | 'flier' | 'legendary' | 'guard0' | 'guard1' | 'guard2' | 'veteranGuard' | 'eliteGuard'>
// Grip pivots measured right and up from the ground anchor. The two
// factions carry different weapons in the same gameplay roles.
const grips: Record<FootArt, readonly [number, number, number, number]> = {
  worker: [3, 9, 4, 8], infantry: [4, 9, 3, 9], archer: [4, 10, 4, 11],
  infantryVeteran: [5, 14, 5, 12], archerVeteran: [5, 15, 4, 14], medic: [4, 14, 6, 13],
  infantryElite: [6, 17, 8, 15], archerElite: [5, 15, 7, 14], engineer: [7, 14, 5, 11],
}

export function isFoot(art: UnitArt): art is FootArt {
  return art in grips
}

export function foot(ctx: OffscreenCanvasRenderingContext2D, parts: OffscreenCanvas, art: FootArt, race: Race, angle: number, frame: number) {
  const column = figureColumn[art] * 48
  const side = Math.cos(angle), forward = Math.abs(side), depth = Math.sin(angle)
  const [look, lift] = idleGestures(frame)
  const rear = depth < -.52
  const stride = frame === 1 ? 1 : frame === 3 ? -1 : 0
  const attack = frame === 4 ? -.2 : frame === 5 ? -.55 : frame === 6 ? 1 : frame === 7 ? .48 : 0
  const index = race === 'humans' ? 0 : 2
  const x = grips[art][index], h = grips[art][index + 1]
  const step = stride * Math.round(h / 5)
  const lean = Math.round(attack * forward * 2)
  const rise = Number(frame === 2) - Math.round(attack * depth)
  ctx.scale(side < 0 ? -1 : 1, 1)
  function layer(row: number, x: number, y: number) {
    ctx.drawImage(parts, column, row * 48, 48, 48, Math.round(x) - 24, Math.round(y) - 48, 48, 48)
  }

  for (const sign of [-1, 1]) {
    const press = sign * step
    const px = press * forward, py = press * depth * projection - Number(press > 0)
    // Keep the lifted boot tucked under the tunic.
    layer(sign === 1 ? 2 : 1, px, py)
    if (py > 0 || rise) layer(sign === 1 ? 2 : 1, px, py - 1 - rise)
  }
  const thrust = attack * 2
  const swing = art === 'infantry' || art === 'infantryElite' || art === 'infantryVeteran' || art === 'worker'
  function weapon() {
    ctx.save()
    const dx = Math.round(forward * thrust), dy = Math.round(depth * thrust) - lift
    if (dx || dy) {
      ctx.fillStyle = race === 'demons' ? '#72263c' : '#754434'
      ctx.fillRect(x + lean - 2, -h - rise + Math.min(0, dy) - 1, 4, 3 + Math.abs(dy))
    }
    ctx.translate(x + lean + dx, -h - rise + dy)
    ctx.rotate(swing ? attack * .65 + depth * .14 : depth * .09)
    layer(4, -x, h)
    ctx.restore()
  }
  if (rear) weapon()
  layer(0, lean, -rise)
  layer(3, lean + Math.round(look * forward / 2), -rise + Math.round(depth))
  if (rear) layer(5, lean, -rise)
  else weapon()
}
