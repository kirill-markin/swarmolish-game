import { chip, debris } from '../src/rendering/damage.ts'
import { pixels, random } from '../src/rendering/pixels.ts'
import { damageY, smoke } from '../src/rendering/sheet.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import type { ArchitectureFrame } from './architecture.ts'

export function damageEffects() {
  const frames: ArchitectureFrame[] = []
  function cell({ u, v, size }: { u: number, v: number, size: number }, frame: number, height: number) {
    const brush = pixels(size * scale, height * scale)
    frames.push({ u: u + frame * size, v, canvas: brush.canvas, translucent: true })
    return brush
  }
  for (let frame = 0; frame < debris.frames; frame++) {
    const brush = cell({ ...debris, v: damageY }, frame, debris.size)
    const { ctx, oval } = brush
    const t = frame / debris.frames
    const rand = random(610)
    ctx.translate(32 * scale, 28 * scale)
    ctx.globalAlpha = 1 - t
    for (let i = 0; i < 7; i++) {
      const x = (rand(37) - 18) * (.3 + t) * scale, y = -rand(16) * t * scale
      const r = Math.round((3 + 5 * Math.sin(t * Math.PI)) * scale)
      oval(x, y, r, r, '#ac7657')
      oval(x, y - 2 * scale, r, r - scale, '#ffdc9b')
    }
    ctx.globalAlpha = Math.min(1, (1 - t) * 3)
    for (let i = 0; i < 5; i++) {
      chip(brush, (i - 2) * (3 + 11 * t), 36 * t * t - (8 + rand(12)) * 4 * t * (1 - t))
    }
  }
  for (let frame = 0; frame < smoke.frames; frame++) {
    const { ctx, oval } = cell(smoke, frame, smoke.height)
    ctx.translate(smoke.size * scale / 2, (smoke.height - 5) * scale)
    for (let i = 0; i < 3; i++) {
      const age = (i + frame / smoke.frames) / 3
      ctx.globalAlpha = .75 * (1 - age)
      const x = (5 * age + 2 * Math.sin(age * 9)) * scale, y = -28 * age * scale
      const r = Math.round((2 + 4 * age) * scale)
      oval(x, y, r, r, '#b9adb5')
      oval(x - scale, y - scale, r - scale, r - scale, '#f3ece6')
    }
  }
  return frames
}
