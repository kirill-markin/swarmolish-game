import { projection } from '../world-core.ts'
import type { pixels } from './pixels.ts'
import { atlasWidth } from './sheet.ts'
import { vanishBottom } from './vanish.ts'

// Width, height, lift and opacity. The feet land just before the rebound.
export const materialize = [
  [.15, .13, 9.5, .22], [.26, .27, 8, .42], [.44, .50, 5.5, .64], [.64, .77, 3, .84],
  [.86, 1.02, 1.5, .96], [.96, 1.10, .5, 1], [1.09, .88, 0, 1], [1.04, .95, 0, 1],
  [.98, 1.03, 0, 1], [1, 1, 0, 1], [1, 1, 0, 1], [1, 1, 0, 1],
] as const

const size = 36
export const summon = { u: atlasWidth - size * materialize.length, v: vanishBottom, size, feet: 24 }

export function paintSummon({ ctx, box, oval, scale }: ReturnType<typeof pixels>) {
  function spark(x: number, y: number, r: number, color: string) {
    const pixel = Math.max(.75, 1 / scale)
    oval(x, y, r, r, '#7130ec66')
    box(x - r, y, 2 * r + pixel, pixel, color)
    box(x, y - r, pixel, 2 * r + pixel, color)
    box(x, y, pixel, pixel, '#fff')
  }

  for (let frame = 0; frame < materialize.length; frame++) {
    ctx.save()
    ctx.translate(summon.u + (frame + .5) * size, summon.v + summon.feet)
    const power = Math.sin((frame + 1) * Math.PI / (materialize.length + 1))
    const radius = [6.5, 6.25, 6, 5.5, 5, 4.75, 6.25, 7.75, 8.75, 9.5, 10, 10.25][frame]
    ctx.globalAlpha = power
    oval(0, 0, radius, radius * projection, '#57ffe047')
    oval(0, 0, radius * .62, radius * .62 * projection, '#fff8a852')
    for (let i = 0; i < 96; i++) {
      if (i % 24 > 18) continue
      const angle = i * Math.PI / 48 + frame / 6
      box(Math.cos(angle) * radius, Math.sin(angle) * radius * projection, .75, .5, i % 24 < 4 ? '#fff5b0' : '#6fffea')
    }
    if (frame < 8) {
      const spin = frame / 7
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5 + spin * Math.PI
        const color = i % 2 ? '#ffda54' : '#63fffa'
        const row = Math.sin(angle) > 0 ? size : 0
        for (let j = 3; j >= 0; j--) {
          const r = 13.75 - 12.25 * spin + .5 * j
          const a = angle - j * .115
          const x = r * Math.cos(a), y = row - 10 + Math.sin(a) * r * projection - 2.5 * Math.sin(spin * Math.PI) + j * .4
          if (j) {
            ctx.globalAlpha = (4 - j) * .16
            box(x, y, .75, .75, color)
          } else {
            ctx.globalAlpha = Math.min(1, (8 - frame) / 3)
            spark(x, y, 1.25 + (i + frame) % 3 / 4, color)
          }
        }
      }
    }
    if (frame < 4) {
      ctx.globalAlpha = 1 - frame / 4
      spark(0, size - 10, 2.5 - frame / 2, '#fff3a1')
    }
    if (frame >= 6) {
      const phase = (frame - 6) / 6
      ctx.globalAlpha = 1 - phase
      for (let i = 0; i < 4; i++) {
        const x = (i % 2 ? 1 : -1) * (4.5 + i + phase * 1.5)
        const y = size - 1.25 - i % 3 * 1.25 - phase * (6 + 1.25 * i)
        spark(x, y, 1.25 - phase, i % 2 ? '#ffda54' : '#63fffa')
      }
    }
    ctx.restore()
  }
}
