import { pixels } from './pixels.ts'
import { tile } from './troop.ts'

export const vanishFrames = 12
export const vanishTop = 2166
export const squash = [
  [32, 32, 0], [36, 24, 0], [26, 31, 1], [22, 26, 4], [16, 18, 8], [11, 12, 11], [6, 6, 13],
] as const
export const vanishBottom = vanishTop + vanishFrames * tile
export const vanishRow = (frame: number) => vanishTop + frame * tile

export function paintVanish({ ctx, box, oval }: ReturnType<typeof pixels>, directions: number, width: number) {
  function star(x: number, y: number, r: number, color: string) {
    oval(x, y, r + 1, r + 1, '#7130ec55')
    box(x - r, y, 2 * r + 1, 1, color)
    box(x, y - r, 1, 2 * r + 1, color)
    if (r > 2) oval(x, y, 2, 2, color)
    box(x, y, 1, 1, 'white')
  }

  for (let frame = 0; frame < vanishFrames; frame++) {
    for (let d = 0; d < directions; d++) {
      ctx.save()
      ctx.translate(width - (directions - d) * tile + 16, vanishRow(frame) + 23)
      if (frame < squash.length) {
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
