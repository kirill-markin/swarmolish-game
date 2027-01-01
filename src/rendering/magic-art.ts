import type { Brush } from './masonry.ts'
import { indicators, sigilSize, sigilX } from './magic-tiles.ts'

const chalk = '#fffee0', gold = '#ffca55', blue = '#78f6fe'
const rings = {
  fire: ['#9b2518', '#ff912b', '#ffde78', '#fe602832'],
  grace: ['#15957e', '#79ff92', '#e3ffbc', '#65feaa30'],
  ice: ['#2d7ab4', blue, '#f3ffff', '#4ccfff3a'],
  gold: ['#be6c28', gold, chalk, '#ffdb641b'],
  void: ['#5734be', '#dd72ff', '#ffe1fd', '#6546d24a'],
  warn: ['#8c2037', '#ff4445', '#ffdb98', '#ff3b334e'],
}

export function paintSigil(brush: Brush, kind: typeof indicators[number]) {
  const { scale, box, line, oval } = brush
  const p = 1 / scale
  function disk(r: number, inner: number, rim: string, core: string) {
    for (let y = -r; y <= r; y += p) {
      const w = Math.sqrt((r + p / 3) ** 2 - y * y)
      const h = Math.sqrt(Math.max(0, inner ** 2 - y * y))
      box(-w, y, w - h + p, p, rim)
      if (h > p) box(-h + p, y, 2 * h - p, p, core)
      box(h, y, w - h + p, p, rim)
    }
  }
  function star(x: number, y: number, r: number, color: string) {
    for (let h = -r; h <= r; h += p) {
      const w = r * .8 / (Math.abs(h) + 1) - .5
      box(x - w, y + h, 2 * w + p, p, color)
    }
  }
  if (Object.hasOwn(rings, kind)) {
    const [rim, mid, light, tint] = rings[kind as keyof typeof rings]
    disk(22.5, 21.5, rim, tint)
    disk(21.5, 20, mid, '#00000000')
    disk(20, 19.5, light, '#00000000')
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8
      const x = Math.cos(a), y = Math.sin(a)
      line(21 * x, 21 * y, x * (i % 4 ? 19 : 16), y * (i % 4 ? 19 : 16), light, 1)
    }
    return
  }
  oval(0, 0, 15, 15, '#ffcd5740')
  star(0, 0, 21, gold)
  star(0, 0, 13, chalk)
}

export function paintIndicators(brush: Brush, top: number) {
  const { ctx } = brush
  for (const kind of indicators) {
    ctx.save()
    ctx.translate(sigilX[kind] + sigilSize / 2, top + sigilSize / 2)
    paintSigil(brush, kind)
    ctx.restore()
  }
}
