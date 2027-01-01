import type { greatSpells } from '../src/rendering/magic-tiles.ts'
import { random, scaledBrushes } from '../src/rendering/pixels.ts'
import { projection } from '../src/world-core.ts'

type Point = [number, number]
const tau = Math.PI * 2

function curve(start: Point, a: Point, b: Point, end: Point, t: number): Point {
  const u = 1 - t
  const at = (axis: number) => u ** 3 * start[axis] + 3 * u * t * (u * a[axis] + t * b[axis]) + t ** 3 * end[axis]
  return [at(0), at(1)]
}

// Coordinates follow the projected 627px studies. Snap each stroke on the final atlas grid.
export function paintGreatDetail(ctx: OffscreenCanvasRenderingContext2D, kind: typeof greatSpells[number], size: number) {
  const scale = size / 627
  const { box, line } = scaledBrushes(ctx, scale)
  const pick = random(411)
  ctx.save()
  ctx.scale(scale, scale)

  function sweep(width: number, color: string, start: Point, a: Point, b: Point, end: Point) {
    const steps = Math.ceil(scale * (Math.hypot(a[0] - start[0], a[1] - start[1])
      + Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(end[0] - b[0], end[1] - b[1])))
    let [x, y] = start
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const w = Math.max(1 / scale, width * Math.sin(Math.PI * t))
      const [dx, dy] = curve(start, a, b, end, t)
      line(x - w / 2, y - w / 2, dx - w / 2, dy - w / 2, color, w)
      x = dx
      y = dy
    }
  }
  function glint(x: number, y: number, r: number) {
    for (let h = -r; h <= r; h += 1 / scale) {
      const span = r * .8 / (2 + 5 * Math.abs(h))
      box(x - span, y + h, 2 * span + 1 / scale, 1 / scale, '#fffde4')
    }
  }
  function crystal(x: number, y: number, w: number, h: number, twist: number) {
    for (let j = -h; j <= h; j += 1 / scale) {
      const span = (1 - Math.abs(j) / h) * w, cx = x + j * twist
      box(cx - span, y + j, 2 * span, 1 / scale, '#155284')
      box(cx - span * .9, y + j, span * .9, 1 / scale, j < 0 ? '#d9ffff' : '#42c9fa')
      box(cx, y + j, span * .75, 1 / scale, j < 0 ? '#55c9e8' : '#2581bc')
    }
  }
  function dome() {
    // The front meridians clasp the central jewel. Keep the glass around them clear.
    for (const sign of [-1, 1]) {
      const p = (x: number, y: number): Point => [315 + sign * x, y]
      sweep(2.4, '#ffd364', p(0, 166), p(76, 195), p(38, 290), p(133, 312))
      sweep(1.3, '#fff7b5', p(0, 162), p(81, 194), p(45, 287), p(133, 312))
      sweep(1.6, '#96f6ff', p(0, 176), p(37, 203), p(48, 245), p(0, 281))
      sweep(1.4, '#7ce9ff', p(0, 286), p(47, 261), p(96, 358), p(144, 328))
      sweep(1.7, '#c6ffff', p(147, 349), p(191, 320), p(199, 282), p(204, 274))
      sweep(1.3, '#78f6ff', p(154, 507), p(208, 467), p(215, 384), p(211, 315))
    }
    crystal(315, 226, 11, 23, 0)
    for (const [x, y, r] of [[312, 211, 13], [176, 304, 13], [112, 274, 7], [448, 299, 8], [302, 129, 16], [461, 518, 11]]) {
      glint(x, y, r)
    }
    for (let i = 1; i < 48; i++) {
      if (i % 12 === 0) continue
      const angle = Math.PI * i / 48, dx = Math.cos(angle), dy = Math.sin(angle) * projection
      const length = i % 3 ? 5 : 12
      line(314 + 226 * dx, 445 + 226 * dy, 314 + (226 - length) * dx, 445 + (226 - length) * dy,
        i % 3 ? '#9cfcff' : '#ffeb97', 1.6)
    }
  }
  function shock() {
    for (let i = 0; i < 54; i++) {
      const a = (i + pick(8) / 10) * tau / 54
      const dx = Math.cos(a), dy = Math.sin(a) * projection
      const r = 220 + pick(70), rise = dy < 0 ? 36 + pick(96) : pick(14)
      const x = 314 + dx * r, y = 408 + dy * r - rise
      crystal(x, y, 2 + pick(5), 4 + pick(10), -dx * .68)
      if (i % 3 === 1) glint(x - 1, y - 6, 4 + pick(7))
      if (i % 3 === 0) {
        const base: Point = [314 + dx * 210, 408 + dy * 210]
        const tip: Point = [x - 4 * dx, y + 3]
        sweep(2, '#a2edff', base, [base[0] + dx * 8, base[1] + dy * 8], tip, tip)
      }
    }
  }
  function quake() {
    for (const [x, y, dx, dy] of [[270, 411, -27, -54], [335, 439, 41, -48], [225, 325, -23, -42],
      [379, 273, -15, -29], [411, 482, 24, -45], [198, 480, -12, -42], [465, 394, 45, -35]]) {
      let a = x, b = y
      for (let i = 1; i <= 7; i++) {
        const u = x + dx * i / 7 + pick(11) - 5, v = y + dy * i / 7
        line(a, b, u, v, '#8e341c', 4 - .42 * i)
        line(a, b, u, v, i < 5 ? '#ffb52e' : '#ed631d', 2 - .22 * i)
        a = u
        b = v
      }
    }
    for (const [x, y] of [[220, 312], [384, 264], [312, 477], [472, 386], [152, 381], [329, 328]]) {
      for (let i = 0; i < 16; i++) {
        const dx = pick(88) - 44, top = y - 9 - pick(84), h = 2 + pick(6)
        const u = x + dx
        line(u, top, u + dx / 7, top - h, '#a3361e', h / 2)
        line(u, top, u + dx / 7, top - h, '#ff9d20', h / 3)
        box(u, top, h / 3, h / 3, '#ffed81')
        if (i % 4 === 1) sweep(1.4, '#fe8629', [u - dx * .23, top + 18], [u, top + 9], [u, top], [u + dx / 7, top - h])
      }
    }
  }
  function wind() {
    for (const [start, a, b, end] of [
      [[119, 269], [52, 230], [138, 155], [302, 115]],
      [[181, 312], [213, 187], [642, 208], [532, 123]],
      [[194, 395], [203, 311], [533, 300], [521, 212]],
      [[242, 462], [231, 385], [514, 366], [439, 292]],
      [[280, 515], [245, 467], [367, 446], [371, 407]],
      [[330, 552], [549, 560], [646, 412], [507, 403]],
    ] as Point[][]) {
      for (let i = 0; i < 3; i++) {
        const shift = (p: Point): Point => [p[0] + i * 2, p[1] - i * 4]
        sweep(i ? 1 : 4, ['#ab91a5', '#ffe4ba', '#746687'][i], start, shift(a), shift(b), end)
      }
      for (let i = 0; i < 10; i++) {
        const [x, cy] = curve(start, a, b, end, pick(100) / 100)
        const y = cy - 7 - pick(12), r = 2 + pick(5)
        line(x, y, x + r, y - r / 2, '#533e55', r * .8)
        line(x, y, x + r, y - r / 2, i % 3 ? '#c29d89' : '#efca8a', r * .4)
      }
    }
  }
  const paint = { protectiveDome: dome, shockWave: shock, earthquake: quake, tornado: wind }[kind]
  paint()
  ctx.restore()
}
