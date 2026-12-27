import { troop, type Troop } from '../content/creatures.ts'
import { archerY } from './archer.ts'
import { armor } from './guard.ts'
import { pixels } from './pixels.ts'
import { tile } from './troop.ts'

// The two rows for each frame sit below the guards, to the right of the bombard range circle.
export const vanishFrames = 12
const vanishTop = armor.frames * armor.height
export const squash = [
  [32, 32, 0], [36, 24, 0], [26, 31, 1], [22, 26, 4], [16, 18, 8], [11, 12, 11], [6, 6, 13],
]
export const vanishBottom = vanishTop + 2 * vanishFrames * tile
export const vanishRow = (frame: number, kind: Troop) => vanishTop + (2 * frame + kind) * tile

export function paintVanish({ canvas, ctx, box, oval }: ReturnType<typeof pixels>, directions: number) {
  const poses = pixels(directions * tile, 2 * tile)
  for (const kind of [troop.infantry, troop.archer]) {
    const y = kind === troop.archer ? archerY : 0
    poses.ctx.drawImage(canvas, 0, y, poses.canvas.width, tile, 0, kind * tile, poses.canvas.width, tile)
  }

  function star(x: number, y: number, r: number, color: string) {
    oval(x, y, r + 1, r + 1, '#7130ec55')
    box(x - r, y, 2 * r + 1, 1, color)
    box(x, y - r, 1, 2 * r + 1, color)
    if (r > 2) oval(x, y, 2, 2, color)
    box(x, y, 1, 1, 'white')
  }

  for (let frame = 0; frame < vanishFrames; frame++) {
    for (const kind of [troop.infantry, troop.archer]) {
      for (let d = 0; d < directions; d++) {
        ctx.save()
        ctx.translate(canvas.width - (directions - d) * tile + 16, vanishRow(frame, kind) + 23)
        if (frame < squash.length) {
          const [width, height, lift] = squash[frame]
          const facing = (d + Math.floor(frame * frame / 3)) % directions
          ctx.drawImage(poses.canvas, facing * tile, kind * tile, tile, tile,
            -Math.round(width / 2), -lift - Math.round(23 * height / tile), width, height)
          const radius = 11 - frame
          for (let i = 0; i < 3; i++) {
            const angle = frame * .9 + i * Math.PI * 2 / 3
            const x = Math.round(radius * Math.cos(angle))
            const y = Math.round(-3 - frame * 2 + 3 * Math.sin(angle))
            star(x, y, 1 + (frame + i) % 2, i ? '#63fffa' : '#ffda54')
          }
        } else {
          const age = frame - squash.length
          for (let i = 0; i < 5; i++) {
            const angle = i * Math.PI * 2 / 5 + d * .4
            const x = Math.round((4 + age * 2) * Math.cos(angle))
            const y = Math.round(-14 + (2 + age) * Math.sin(angle))
            star(x, y, 2 - Math.floor(age / 2), i % 2 ? '#ffda54' : '#63fffa')
          }
          if (age < 3) star(0, -15, 6 - age * 2, '#fff3a1')
        }
        ctx.restore()
      }
    }
  }
}
