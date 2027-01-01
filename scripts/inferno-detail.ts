import { random, scaledBrushes } from '../src/rendering/pixels.ts'
import { projection } from '../src/world-core.ts'
import { cell } from './magic-projection.ts'

type Kind = 'quake' | 'fissures' | 'phoenix' | 'hellfire' | 'fireTrail' | 'flight'

const ivory = '#fffdd6', gold = '#ffcb57', amber = '#fc7d24', scarlet = '#cf3919'

export function paintInfernoDetail(ctx: OffscreenCanvasRenderingContext2D, kind: Kind, size: number) {
  const scale = size / cell
  const { line, box } = scaledBrushes(ctx, scale)
  const pick = random(324)
  ctx.save()
  ctx.scale(scale, scale)

  // Follow the projected painting, tapering each strand to one atlas pixel.
  function strand(color: string, width: number, x: number, y: number, a: number, b: number, u: number, v: number) {
    const n = Math.ceil((Math.hypot(a - x, b - y) + Math.hypot(u - a, v - b)) * scale)
    for (let i = 0; i <= n; i++) {
      const t = i / n, s = 1 - t
      const w = Math.max(1 / scale, width * Math.sin(Math.PI * t))
      box(x * s * s + 2 * a * s * t + u * t * t - w / 2, y * s * s + 2 * b * s * t + v * t * t - w / 2, w, w, color)
    }
  }

  function ember(x: number, y: number, dx: number, dy: number) {
    line(x, y, x + dx, y + dy, scarlet, 2)
    line(x, y, x + dx * .8, y + dy * .8, gold, 1)
    box(x, y, 1, 1, ivory)
  }

  function quake() {
    // Broken pressure waves share the ground ring's half-depth projection.
    for (let i = 0; i < 13; i++) {
      const r = 112 + pick(9)
      const start = i * .48 + pick(8) * .02
      if (Math.sin(start + .14) < -.45 && Math.abs(Math.cos(start + .14)) > .2) continue
      for (let j = 0; j < 46; j++) {
        const a = start + j * .006
        const w = .45 + Math.sin(j * Math.PI / 46)
        box(128 + r * Math.cos(a), .57 * cell + projection * r * Math.sin(a), w, w, i % 3 ? gold : ivory)
      }
    }
    for (const [x, y, dx, dy] of [[57, 84, 15, 42], [86, 93, 7, 42], [175, 91, -15, 34], [204, 100, -16, 43]]) {
      strand('#bd9065', 1.8, x, y, x + dx / 3, y + dy / 2, x + dx, y + dy)
      strand('#302333', 1.3, x + 7, y, x + 9 + dx / 2, y + 15, x + dx + 5, y + dy)
      line(x, y, x + 6, y + 3, '#ffe29e', .8)
    }
    for (let i = 0; i < 40; i++) {
      const x = 20 + pick(213), y = 33 + pick(76), w = 1 + pick(4)
      const tilt = x < 128 ? w / 2 : -w / 2
      line(x - w, y, x, y + tilt, '#47343a', w)
      line(x - w, y, x, y + tilt, '#c99468', w * .5)
      box(x - w, y, 1, 1, gold)
    }
  }

  function fissures() {
    // Chipped faces above each branch of the glowing seam.
    for (const [x, y, length] of [[84, 149, 27], [131, 123, 32], [189, 109, 16]]) {
      line(x, y, x + length, y - length * projection, '#a46042', .8)
      for (let i = 0; i < length; i += 4 + pick(6)) {
        const top = y - i * projection
        line(x + i, top, x + i, top + 5 + pick(5), '#332333', 1.2)
        box(x + i - 1, top - .8, 2, 1, '#e99a55')
      }
    }
    for (const [x, y, u, v] of [[65, 180, 90, 174], [96, 172, 117, 157], [124, 154, 142, 147],
      [148, 147, 168, 131], [105, 176, 127, 191], [151, 110, 178, 117]]) {
      strand('#fff395', 1.5, x, y, u, y + (v - y) / 3, u, v)
      for (let i = 0; i < 5; i++) ember(x + pick(19), y - pick(28), pick(5) - 2, -2 - pick(5))
    }
  }

  function phoenix() {
    for (const sign of [-1, 1]) {
      const wing = (x: number) => 128 + sign * x
      for (const [x, y, a, b, u, v] of [[28, 91, 85, 67, 87, 30], [36, 90, 86, 80, 107, 47],
        [44, 92, 82, 98, 116, 73], [24, 98, 41, 98, 57, 113], [15, 96, 34, 109, 36, 118]]) {
        strand(gold, 3.2, wing(x), y, wing(a), b, wing(u), v)
        strand('#fff6a2', .95, wing(x), y, wing(a), b - 1, wing(u), v)
      }
      strand(ivory, 2, wing(72), 120, wing(131), 152, wing(40), 213)
      for (let j = 0; j < 12; j++) ember(wing(42 + pick(63)), 161 + pick(39), sign * 2, -4 - pick(7))
    }
    strand(ivory, 3.5, 151, 77, 132, 105, 118, 120)
    strand(ivory, 2, 117, 121, 113, 143, 143, 181)
    strand(gold, 1.6, 166, 35, 136, 35, 107, 64)
    line(147, 42, 153, 40, '#7c2120', 1.7)
    box(150, 41, 2, 1, ivory)
  }

  function flight() {
    strand(ivory, 3, 73, 179, 120, 115, 165, 104)
    strand(gold, 2, 104, 149, 136, 138, 187, 80)
    strand(amber, 2.5, 91, 203, 108, 182, 152, 167)
    strand(ivory, 2.4, 17, 195, 33, 134, 83, 153)
    for (let i = 0; i < 16; i++) {
      const x = 89 + pick(104)
      ember(x, 227 - x * .8 + (i % 2 ? 42 : -52), 4 + pick(6), -4)
    }
  }

  function breath() {
    if (kind === 'hellfire') {
      strand(ivory, 5, 48, 85, 118, 159, 159, 161)
      strand(ivory, 3, 113, 142, 169, 163, 189, 201)
      strand(gold, 2, 116, 186, 150, 203, 167, 193)
      strand(amber, 2, 43, 74, 88, 85, 95, 106)
    } else {
      strand(gold, 1.8, 33, 115, 69, 134, 91, 142)
      strand(amber, 2, 55, 134, 98, 147, 145, 178)
      strand(ivory, 1.5, 112, 160, 155, 181, 190, 195)
    }
    for (let i = 0; i < 23; i++) {
      const x = 42 + pick(177)
      const y = 103 + (x - 34) * projection - pick(kind === 'hellfire' ? 77 : 43)
      ember(x, y, 2 + pick(4), -2 - pick(6))
    }
  }

  const paint = { quake, fissures, phoenix, flight, hellfire: breath, fireTrail: breath }[kind]
  paint()
  ctx.restore()
}
