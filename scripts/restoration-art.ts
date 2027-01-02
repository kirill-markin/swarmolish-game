import { random } from '../src/random.ts'
import { groundOffset } from '../src/rendering/magic-tiles.ts'
import { projection } from '../src/world-core.ts'
import { cell } from './magic-projection.ts'

type Shape = (color: string, ...points: number[]) => void
const cx = cell / 2, cy = cell * (.5 + groundOffset)
const turn = Math.PI * 2

// Resolve every edge on the destination grid, including the thin facets of the feathers.
export function contours(ctx: OffscreenCanvasRenderingContext2D, size: number): Shape {
  return (color, ...points) => {
    let top = size, bottom = 0
    for (let i = 0; i < points.length; i += 2) {
      points[i] *= size / cell
      points[i + 1] *= size / cell
      top = Math.min(top, points[i + 1])
      bottom = Math.max(bottom, points[i + 1])
    }
    const cuts: number[] = []
    ctx.fillStyle = color
    for (let y = Math.round(top); y < bottom - .5; y++) {
      cuts.length = 0
      for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
        const a = points[j + 1], b = points[i + 1]
        if ((a > y + .5) !== (b > y + .5)) {
          cuts.push(Math.round(points[j] + (points[i] - points[j]) * (y + .5 - a) / (b - a)))
        }
      }
      cuts.sort((a, b) => a - b)
      for (let i = 0; i < cuts.length; i += 2) ctx.fillRect(cuts[i], y, cuts[i + 1] - cuts[i], 1)
    }
  }
}

function place(draw: Shape, x: number, y: number, w: number, h: number): Shape {
  return (color, ...points) => draw(color, ...points.map((v, i) => i % 2 ? y + v * h : x + v * w))
}

function glint(draw: Shape, x: number, y: number, r: number, color: string) {
  const star = place(draw, x, y, r, r)
  star(color, 0, -1, .2, -.18, .8, 0, .2, .17, 0, 1, -.2, .17, -.8, 0, -.2, -.18)
}

function band(draw: Shape, color: string, radius: number, width: number, start: number, arc: number) {
  const outside: number[] = [], inside: number[] = []
  const n = Math.ceil(arc * 120)
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = start + arc * t
    const x = Math.cos(a), y = Math.sin(a) * projection
    const span = arc === turn ? width : width * Math.sin(Math.PI * t) * (1.55 - t)
    outside.push(cx + x * radius, cy + y * radius)
    inside.push(cy + y * (radius - span), cx + x * (radius - span))
  }
  draw(color, ...outside, ...inside.reverse())
}

function cross(draw: Shape) {
  for (const [s, color] of [[1.12, '#4ed89948'], [1, '#216e5d'], [.9, '#97e86b'], [.72, '#fffdaa']] as const) {
    const arm = .36 * s
    draw(color, -arm, -s, arm, -s, arm, -arm, s, -arm, s, arm, arm, arm, arm, s, -arm, s, -arm, arm, -s, arm, -s, -arm, -arm, -arm)
  }
  draw('#fffde5', -.25, -.72, .25, -.72, -.05, -.08, -.72, .25, -.72, -.25, -.25, -.25)
  draw('#51b565', .72, .26, .9, .32, .32, .32, .32, .89, -.32, .89, -.26, .72, .26, .72, .26, .26)
  glint(draw, 0, 0, .51, '#ffffff')
}

function leaf(draw: Shape) {
  draw('#247e55', -.06, .17, .05, -.1, .16, -.45, .55, -.77, .92, -.9, 1, -1, .9, -.6, .77, -.32, .5, -.11, .13, -.04)
  draw('#84ca44', 0, 0, .1, -.28, .12, -.45, .37, -.69, .59, -.84, .93, -.9, 1, -1, .69, -.55, .4, -.23)
  draw('#c8ed63', .08, -.24, .12, -.45, .37, -.69, .59, -.84, .93, -.9, 1, -1, .76, -.8, .39, -.61)
  draw('#55a544', .25, -.15, .55, -.45, .7, -.38, .51, -.22)
  draw('#99cd52', .57, -.19, .67, -.39, .87, -.56, .76, -.28)
  draw('#c8ed63', .36, -.37, .39, -.63, .42, -.45, .58, -.54)
  draw('#b8db59', .25, -.17, .58, -.28, .4, -.27)
  draw('#deff92', -.06, .14, .23, -.27, .73, -.69, .45, -.4)
}

function healing(draw: Shape) {
  for (let i = 0; i < 5; i++) {
    const a = i * turn / 5
    band(draw, '#1a865da0', 116, 10, a, 1.53)
    band(draw, '#67d787', 113, 4, a + .1, .96)
    band(draw, '#225955ae', 100, 19, a - .4, 1.86)
    band(draw, '#94de55', 94, 10, a - .48, 1.46)
    band(draw, '#efff90', 93, 5, a - .36, 1.03)
    band(draw, '#38c498b0', 76, 5, a - .95, .97)
    for (let j = 0; j < 4; j++) {
      const b = a + .21 * j
      const r = 99 + 4 * Math.cos(5 * b)
      const x = cx + r * Math.cos(b), y = cy + r * projection * Math.sin(b)
      const sign = Math.sin(b) > 0 ? 1 : -1
      leaf(place(draw, x, y, (8 - j) * sign, Math.cos(b) * 4 + 7))
    }
  }
  for (const [x, y, w, h] of [
    [16, 153, 16, 24], [33, 143, 23, 21], [45, 192, 25, 38], [77, 151, 31, 20],
    [95, 85, -19, 21], [136, 49, 17, 21], [203, 114, -24, 31], [212, 124, 10, 14],
    [211, 168, 24, 29], [183, 178, 15, 12], [132, 213, 25, 33], [168, 220, 10, 13], [54, 224, -11, 11],
  ]) leaf(place(draw, x, y, w, h))
  for (const [x, y, r] of [[68, 114, 10], [120, 60, 11], [149, 95, 16], [176, 133, 11], [96, 185, 7]]) {
    cross(place(draw, x, y, r, r))
  }
  glint(draw, 128, cy + 55, 10, '#fffda7')
}

function spirit(draw: Shape) {
  for (const side of [-1, 1]) {
    const wing = place(draw, 0, 0, side, 1)
    for (let i = 3; i >= 0; i--) {
      const feather = place(wing, 5 + i, 14 + i * 4.2, 1 - i * .14, 1 - i * .235)
      feather('#bc733c', 0, 3, 10, -6, 21, -10, 35, -10, 52, -16, 43, -6, 29, 2, 18, 2, 9, 7)
      feather('#eeb362', 0, 2, 10, -7, 21, -11, 35, -11, 52, -16, 40, -6, 29, -1, 18, -1, 9, 5)
      feather('#ffe59a', 1, 1, 10, -7, 21, -11, 35, -11, 52, -16, 39, -9, 22, -8, 14, -5)
      feather('#fff9cf', 5, 1, 18, -6, 28, -6, 17, -4)
      feather('#ffda79', 22, -4, 33, -7, 42, -9, 33, -5)
    }
    wing('#e99b45', 4, 16, 17, 10, 25, 8, 21, 12, 14, 17, 7, 18)
    wing('#fff4bb', 5, 16, 14, 9, 26, 7, 21, 10, 17, 11, 12, 15, 11, 14, 8, 17)
  }
  draw('#ffcc6d', 7, 18, 8, 49, -8, 77, -22, 88, -30, 108, -28, 88, -12, 73, 2, 51)
  draw('#fff7b2', 7, 23, 8, 49, -3, 68, 3, 50)
  draw('#efac4b', -5, 7, 5, 7, 11, 27, 8, 38, -7, 61, -20, 74, -32, 102, -31, 73, -23, 52, -10, 38)
  draw('#ffe691', -4, 6, 4, 6, 7, 28, 3, 40, -12, 59, -24, 69, -32, 96, -29, 68, -21, 53, -9, 37)
  draw('#fffad0', -4, 8, 2, 8, 2, 25, -6, 39, -18, 54, -29, 73, -23, 52, -10, 35)
  draw('#ffe195', -3, 11, -18, 25, -33, 31, -45, 45, -38, 31, -21, 22, -9, 11)
  draw('#fffbd1', -3, 10, -18, 24, -32, 29, -41, 36, -36, 29, -21, 21, -9, 10)
  draw('#ffd77b', 5, 10, 14, 25, 16, 37, 13, 47, 13, 34, 4, 17)
  draw('#ffeca8', -6, 30, -15, 47, -32, 55, -37, 64, -34, 52, -18, 44)
  draw('#fff8cc', -8, -2, -5, -7, 2, -8, 7, -5, 8, 2, 4, 8, -3, 8, -8, 4)
  draw('#ffdb85', -5, -1, -3, -5, 3, -5, 6, -2, 4, 5, -2, 6, -5, 3)
  glint(draw, -4, -4, 5, '#ffffff')
  glint(draw, 0, 17, 10, '#ffffff')
}

function resurrection(draw: Shape) {
  for (const side of [-1, 1]) {
    const wisp = place(draw, cx, cy, side, 1)
    wisp('#b370eb70', 94, 0, 102, -20, 98, -33, 75, -51, 72, -64, 86, -79, 76, -60, 85, -51, 106, -37, 109, -25, 106, -15)
    wisp('#edb4ffc0', 108, -25, 104, -34, 86, -47, 98, -40, 106, -34)
    wisp('#9b5bccad', 68, -8, 87, -29, 86, -42, 94, -32, 90, -24)
  }
  band(draw, '#622d9070', 101, 101, 0, turn)
  for (const r of [94, 78]) {
    band(draw, '#884cc1', r + 2, 7, 0, turn)
    band(draw, '#ef9dff', r, 3, 0, turn)
    band(draw, '#ffe6ad', r - .3, 1, .47, 2)
  }
  for (let i = 0; i < 32; i++) {
    const a = i * turn / 32
    const x = cx + 84 * Math.cos(a), y = cy + 84 * Math.sin(a) * projection
    const r = i % 4 ? 1.8 : 5
    draw('#ffc5fe', x - r, y, x, y - r * projection, x + r, y, x, y + r * projection)
    if (i % 4 === 0) draw('#813bbf', x - 3, y, x, y - 1.5, x + 3, y, x, y + 1.5)
  }
  const ray = place(draw, cx, cy, 1, projection)
  for (let i = 0; i < 8; i++) {
    const a = i * turn / 8
    const x = Math.cos(a), y = Math.sin(a) * projection
    ray('#d47cff', 0, 0, 76 * x - y, 76 * y + x, 92 * x, 92 * y, 76 * x + y, 76 * y - x)
    if (i % 2) continue
    glint(draw, cx + 93 * x, cy + 93 * y, 17, '#ac5edb')
    glint(draw, cx + 93 * x, cy + 93 * y, 11, '#ffd372')
    glint(draw, cx + 93 * x, cy + 93 * y, 7, '#fffbd5')
  }
  glint(draw, cx, cy, 24, '#f3a5ff')
  glint(draw, cx, cy, 16, '#ffef9f')
  glint(draw, cx, cy, 9, '#ffffff')
  for (const [x, y, s] of [[68, 78, .57], [188, 96, -.54], [139, 26, 1]]) {
    spirit(place(draw, x, y, s, Math.abs(s)))
  }
}

export function paintRestoration(ctx: OffscreenCanvasRenderingContext2D, kind: 'healing' | 'resurrection', size: number) {
  ctx.save()
  const draw = contours(ctx, size)
  const roll = random(91)
  const life = kind === 'healing'
  const color = life ? '#99faaa' : '#f6bcff'
  for (let i = 0; i < 52; i++) {
    const x = 26 + roll(203), y = cy + roll(38) - 27
    const h = roll(117) + 10
    draw(color + '19', x, y, x - 1, y - h * .28, x, y - h, x + 1, y - h * .28)
    glint(draw, x, y - h, 1 + roll(5), i % 3 ? color : '#fffbb0')
  }
  if (life) healing(draw)
  else resurrection(draw)
  ctx.restore()
}
