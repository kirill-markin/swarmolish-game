import { random, scaledBrushes } from '../src/rendering/pixels.ts'
import { projection } from '../src/world-core.ts'

type Light = 'presence' | 'pillar' | 'lava' | 'infernalGate'

export function paintKingdomDetail(ctx: OffscreenCanvasRenderingContext2D, kind: Light, size: number) {
  const scale = size / 256
  const next = random(712)
  const { box, line } = scaledBrushes(ctx, scale)
  ctx.save()
  ctx.scale(scale, scale)
  const cream = '#fffdda', gold = '#ffcb5c', amber = '#e38131'
  function glint(x: number, y: number, r: number) {
    box(x - .5, y - r, 1, r * 2, gold)
    box(x - .75 * r, y - .5, 1.5 * r, 1, gold)
    box(x - 1, y - 1, 2, 2, cream)
  }
  if (kind === 'presence' || kind === 'pillar') {
    const ray = kind === 'pillar'
    const cy = ray ? 256 * .71 : 128
    const radius = ray ? 105 : 116
    for (let i = 0; i < 128; i++) {
      const a = i * Math.PI / 64
      const x = Math.cos(a), y = Math.sin(a) * projection
      const r = i % 8 ? radius - 3 : radius - 6
      line(128 + x * radius, cy + y * radius, 128 + x * r, cy + y * r, i % 4 ? amber : cream, .8)
      if (i % 16 === 0) glint(128 + x * (radius - 2), cy + y * (radius - 2), 3)
    }
    if (ray) for (let i = 0; i < 54; i++) {
      const x = 128 + (i % 2 ? 1 : -1) * (10 + next(48))
      const y = 18 + next(144)
      line(x, y, x, y - 3 - next(10), i % 3 ? '#ffda7480' : cream, .7)
      if (i % 6 === 0) glint(x, y, 2 + next(3))
    }
  } else {
    const gate = kind === 'infernalGate'
    // Ember trails rise from the liquid or inside the throat of the gate.
    for (let i = 0; i < 82; i++) {
      const a = next(628) / 100
      const r = next(gate ? 25 : 90)
      const x = 128 + r * Math.cos(a), y = (gate ? 203 : 154) + r * Math.sin(a) * projection
      if (!gate) {
        const color = i % 3 ? '#ffcd56' : '#fff99c'
        const w = 1 + next(5)
        line(x - w, y, x + w, y, color, .8)
        line(x - w, y, x - w / 2, y - 1.5, color, .8)
      }
      const top = y - next(gate ? 144 : 95)
      line(x, top, x + 1, top - 4, '#fa6a27', 1)
      box(x, top - 1, .9, 1.5, '#fff0a0')
    }
    if (gate) for (const x of [72, 186]) for (const y of [125, 146, 167]) {
      line(x - 3, y, x, y - 5, amber, 1)
      line(x, y - 5, x + 3, y, gold, 1)
      line(x + 3, y, x, y + 5, amber, 1)
      line(x, y + 5, x - 3, y, gold, 1)
      box(x, y, 1, 2, cream)
    }
  }
  if (kind === 'pillar') {
    const fade = ctx.createLinearGradient(0, 0, 0, 38)
    fade.addColorStop(0, '#0000')
    fade.addColorStop(1, '#000')
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 256, 256)
  }
  ctx.restore()
}
