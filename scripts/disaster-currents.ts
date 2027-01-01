import { brushes, pixels } from '../src/rendering/pixels.ts'
import { projection } from '../src/world-core.ts'

const tau = 2 * Math.PI
const violet = ['#271831', '#372043', '#482954', '#5a3261', '#764378', '#965780', '#cc7a70']

// The inclined ring and core stay fixed while new streams wind in behind
// them. Feather the painted purple wisps into the moving outer arms.
export function horizon(ctx: OffscreenCanvasRenderingContext2D, image: CanvasImageSource, row: number, column: number) {
  const { canvas, ctx: rim } = pixels(512, 512)
  rim.drawImage(image, column * 640, row * 640, 640, 640, 0, 0, 512, 512)
  const frame = rim.getImageData(0, 0, 512, 512)
  for (let y = -256; y < 256; y++) {
    for (let x = -256; x < 256; x++) {
      const alpha = ((y + 256) * 512 + x + 256) * 4 + 3
      if (!frame.data[alpha]) continue
      const ring = Math.hypot((x - .17 * y) / 4, y + .17 * x)
      const fade = Math.max((54 - ring) / 16, (82 - Math.hypot(x, y)) / 18)
      frame.data[alpha] *= Math.max(0, Math.min(1, fade))
    }
  }
  rim.putImageData(frame, 0, 0)
  ctx.drawImage(canvas, -256, -256)
}

export function accretion(ctx: OffscreenCanvasRenderingContext2D, t: number) {
  const { box } = brushes(ctx)
  for (let y = -210; y <= 210; y += 2) {
    for (let x = -236; x <= 236; x += 2) {
      const r = Math.hypot(x, y * 1.15)
      if (r > 236 || r < 51) continue
      const angle = Math.atan2(y, x)
      const phase = angle - tau * t
      const turn = phase + 1.7 * Math.log(r / 51) + .36 * Math.sin(2 * phase + r / 110)
      const lip = Math.sin(phase * 3 + .8) * 13 + Math.cos(phase * 5) * 9
      const outer = 208 + lip + 4 * Math.cos(2 * angle - tau * t)
      const taper = Math.max(0, (r - 82) / (outer - 82))
      const crest = Math.cos(5 * turn)
      const curl = .14 * Math.sin(11 * turn + r / 30)
      const trail = crest - taper * 1.7 + .64 + curl
      const fringe = Math.sin(9 * turn + .7) - 1.55 * taper + .42
      if (trail < 0 && fringe < 0) continue
      const glow = Math.min(1, Math.max(0, (123 - r) / 54))
      const stripe = Math.cos(33 * turn + .66 * Math.sin(7 * phase))
      const shade = Math.min(6, Math.floor(2.5 * Math.max(trail, fringe * .85) + stripe * .72 + glow * 2.4 + .25))
      box(x, y, 2, 2, violet[Math.max(0, shade)])
    }
  }
}

// Spray and molten jets follow staggered parabolas from the impact to the
// outer lip. Paint the shaded body first, then the narrow crest and beads.
export function surge(ctx: OffscreenCanvasRenderingContext2D, t: number, water: boolean) {
  const { line, oval } = brushes(ctx)
  const colors = water ? ['#094058', '#167081', '#5eb2b4', '#fff9df'] : ['#7a2931', '#ce4222', '#ff9127', '#fff4af']
  for (let i = 0; i < 13; i++) {
    const angle = i * 2.4
    const age = (t + .04 - .09 * (i % 4)) * 1.56
    if (age <= 0 || age > 1) continue
    const range = 148 + i % 5 * 21
    const height = 111 + (i * 43 % 132)
    const length = Math.min(age, .19 * (1 - age))
    for (let band = 0; band < colors.length; band++) {
      let x = 0, y = 0
      for (let k = 0; k <= 30; k++) {
        const f = age - length * (1 - k / 30)
        const r = range * (.12 + .88 * f)
        const rise = height * 4 * f * (1 - f)
        const dx = Math.cos(angle) * r, dy = Math.sin(angle) * r * projection - rise
        const width = Math.ceil((water ? 10 : 6) * (1 - .25 * band) * (1 - f) * Math.sin((k + 1) * Math.PI / 35))
        if (k) line(x - width / 2, y - width / 2, dx - width / 2, dy - width / 2, colors[band], width)
        x = dx
        y = dy
      }
      const bead = (water ? 5 : 4) - band
      oval(x - band / 2, y - band / 2, bead, bead + 2, colors[band])
    }
  }
}
