import { pixels } from './pixels.ts'
import { tile } from './troop.ts'

export const vanishFrames = 12
export const vanishTop = 2166
export const squash = [
  [32, 32, 0], [36, 24, 0], [26, 31, 1], [22, 26, 4], [16, 18, 8], [11, 12, 11], [6, 6, 13],
] as const
export const vanishBottom = vanishTop + vanishFrames * tile
export const vanishRow = (frame: number) => vanishTop + frame * tile

export function paintVanish({ ctx, box, oval, scale }: ReturnType<typeof pixels>, directions: number, width: number) {
  const pixel = 1 / scale
  const core = scale > 1 ? pixel : 0
  function star(x: number, y: number, r: number, color: string) {
    oval(x, y, r + 1, r + 1, scale === 1 ? '#7130ec55' : '#7130ec33')
    if (scale > 1) {
      oval(x, y, r * .75 + .5, r * .75 + .5, '#7130ec44')
      oval(x, y, r * .5, r * .5, color + '55')
    }
    for (let i = 0; i < scale; i++) {
      const inset = i / scale
      const length = Math.round(r * (1 - inset) ** 2 * scale) * pixel
      const stroke = 2 * inset + pixel
      box(x - length, y - inset, 2 * length + pixel, stroke, color)
      box(x - inset, y - length, stroke, 2 * length + pixel, color)
    }
    if (r > 2) oval(x, y, 2, 2, color)
    if (scale > 1 && r > 2) oval(x, y, r / 4, r / 4, 'white')
    box(x - core, y - core, 2 * core + pixel, 2 * core + pixel, 'white')
  }

  for (let frame = 0; frame < vanishFrames; frame++) {
    for (let d = 0; d < directions; d++) {
      ctx.save()
      ctx.translate(width - (directions - d) * tile + 16, vanishRow(frame) + 23)
      if (frame < squash.length) {
        const radius = 11 - frame
        for (let i = 0; i < 3; i++) {
          const angle = frame * .9 + i * Math.PI * 2 / 3
          const x = radius * Math.cos(angle)
          const y = -3 - frame * 2 + 3 * Math.sin(angle)
          star(x, y, 1 + (frame + i) % 2, i ? '#63fffa' : '#ffda54')
        }
      } else {
        const age = frame - squash.length
        for (let i = 0; i < 5; i++) {
          const angle = i * Math.PI * 2 / 5 + d * .4
          const x = (4 + age * 2) * Math.cos(angle)
          const y = -14 + (2 + age) * Math.sin(angle)
          star(x, y, 2 - Math.floor(age / 2), i % 2 ? '#ffda54' : '#63fffa')
        }
        if (age < 3) star(0, -15, 6 - age * 2, '#fff3a1')
      }
      ctx.restore()
    }
  }
}
