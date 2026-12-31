import type { Brush } from './masonry.ts'
import { sigils, sigilSize, sigilX, type Sigil } from './magic-tiles.ts'

const chalk = '#fffee0', gold = '#ffca55', ink = '#292237', ember = '#f65928', blue = '#78f6fe'
const rings = {
  fire: ['#9b2518', '#ff912b', '#ffde78', '#fe602832'],
  grace: ['#15957e', '#79ff92', '#e3ffbc', '#65feaa30'],
  ice: ['#2d7ab4', blue, '#f3ffff', '#4ccfff3a'],
  gold: ['#be6c28', gold, chalk, '#ffdb641b'],
  void: ['#5734be', '#dd72ff', '#ffe1fd', '#6546d24a'],
  warn: ['#8c2037', '#ff4445', '#ffdb98', '#ff3b334e'],
}

function paintSigil(brush: Brush, kind: Sigil) {
  const { ctx, scale, box, line, oval } = brush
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
  switch (kind) {
    case 'star':
      oval(0, 0, 15, 15, '#ffcd5740')
      star(0, 0, 21, gold)
      star(0, 0, 13, chalk)
      break
    case 'spark':
    case 'soul':
    case 'beam':
    case 'blood': {
      const bright = kind === 'soul' ? blue : kind === 'blood' ? '#ffc649' : kind === 'beam' ? '#ff8cb4' : gold
      const dark = kind === 'soul' ? '#4677ed' : kind === 'blood' ? '#e31f37' : kind === 'beam' ? '#ff103d' : ember
      oval(0, 0, 22, 22, dark + '44')
      oval(0, 0, 16, 16, dark + 'ad')
      oval(0, 0, 11, 11, bright)
      oval(0, 0, 6, 6, chalk)
      break
    }
    case 'flame':
    case 'meteor': {
      const trail = kind === 'meteor'
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 9
        const reach = [29, 42, 24][i]
        for (let h = 0; h < reach; h += p) {
          const t = h / reach, w = (1 - t) * 11
          const cx = x + (trail ? 0 : Math.sin(h * .23 + i * 4) * 3)
          box(cx - w, 20 - h, 2 * w + p, p, '#c82926')
          box(cx - w * .87, 20 - h, w * 1.74, p, t < .65 ? '#ff8323' : ember)
          if (t < .67) box(cx - w * .6, 20 - h, w * 1.2, p, t < .35 ? chalk : gold)
        }
      }
      if (trail) {
        oval(0, 10, 13, 12, gold)
        oval(0, 10, 11, 10, '#633444')
        oval(-3, 7, 7, 6, '#a35b52')
        line(-7, 14, 4, 8, ember, 2)
        line(1, 16, 4, 8, gold, 1)
      }
      break
    }
    case 'glacier':
    case 'shard': {
      const h = kind === 'glacier' ? 42 : 33
      for (let y = 0; y < h; y += p) {
        const width = Math.min(20, (h - y) * .8) * (kind === 'shard' ? .4 : 1)
        const x = -width * .5 - y / 6
        box(x - 1, 21 - y, width * 1.55 + 2, p, '#285389')
        box(x, 21 - y, width * 1.55, p, '#4496d2')
        box(x, 21 - y, width * .85, p, blue)
        box(x, 21 - y, width * .34, p, '#ecffff')
      }
      star(-2, -8, 6, chalk)
      break
    }
    case 'stone':
    case 'moon': {
      const moon = kind === 'moon'
      const colors = moon ? ['#67518f', '#9488ca', '#c4b8e3', '#e5e9ff'] : ['#463647', '#785863', '#b08b83', '#ecd8aa']
      oval(0, 0, 22, 22, ink)
      oval(0, 0, 21, 21, colors[0])
      oval(-2, -2, 19, 18, colors[1])
      oval(-5, -5, 15, 15, colors[2])
      oval(-8, -9, 10, 9, colors[3])
      for (const [x, y, r] of [[-9, -6, 6], [7, -13, 3], [3, 5, 7], [14, -2, 2], [-10, 10, 3]]) {
        oval(x, y, r, r * .82, colors[3])
        oval(x, y - 1, r, r * .8, colors[0])
        oval(x + 1, y, r * .7, r * .56, colors[1])
      }
      break
    }
    case 'fist': {
      function slab(x: number, y: number, w: number, h: number) {
        box(x - 1, y - 1, w + 2, h + 2, ink)
        box(x, y, w, h, '#6d5063')
        box(x, y, w - 2, h - 4, '#a37c75')
        box(x, y, w - 3, 3, '#e1b993')
        box(x, y, 1, h - 4, '#c59d84')
      }
      slab(-12, -20, 24, 21)
      slab(-17, -11, 34, 20)
      box(-16, -14, 32, 4, '#8a4c32')
      box(-16, -14, 30, 2, gold)
      for (let i = 0; i < 4; i++) slab(-16 + i * 8, 3, 7, i === 3 ? 12 : 16 - i)
      slab(-20, -6, 9, 15)
      line(-16, -2, -6, 4, ink, 2)
      line(-17, -4, -7, 2, '#fff197', 1)
      break
    }
    case 'dome':
      for (let y = -22; y <= 0; y += p) {
        const w = Math.sqrt(Math.max(0, 22 ** 2 - y ** 2))
        box(-w, y + 7, w * 2 + p, p, y < -16 ? '#8dfdff74' : '#63acff37')
        box(-w, y + 7, 1, p, blue)
        box(w - 1, y + 7, 1, p, blue)
      }
      oval(0, 7, 22, 10, '#65ebfc27')
      for (const x of [-14, 0, 14]) {
        line(x - 7, 1, x, -3, '#d7faff80', .5)
        line(x + 7, 1, x, -3, '#d7faff80', .5)
        line(x, -3, x, -9, '#d7faff80', .5)
      }
      star(-11, -11, 6, '#e4ffff')
      break
    case 'vortex':
      disk(21, 15, '#83cfec55', '#518aca44')
      for (let a = 0; a < 5; a += .02 / scale) box(Math.cos(a) * 20, Math.sin(a) * 20, 2, 1, '#e3ffff')
      break
    case 'clock':
      disk(22, 20, gold, '#271d5477')
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6
        line(Math.cos(a) * 19, Math.sin(a) * 19, Math.cos(a) * 16, Math.sin(a) * 16, chalk, 1)
      }
      line(0, 0, 0, -13, gold, 2)
      line(0, 0, 9, 5, chalk, 2)
      break
    case 'heart':
    case 'heal': {
      const color = kind === 'heart' ? '#ea3559' : '#22cc78'
      for (let j = 0; j < 3; j++) {
        const size = 8 - j * 2
        const tint = [ink, color, chalk][j]
        box(-size, -size - 12, size * 2, size * 2 + 24, tint)
        box(-size - 12, -size, size * 2 + 24, size * 2, tint)
      }
      break
    }
    case 'gate':
    case 'eclipse':
      disk(22, 20, '#7837db99', '#2910387a')
      disk(20, 18, '#e097fc', kind === 'gate' ? '#37205caa' : '#090517')
      disk(18, 17, '#ffeedf', '#00000000')
      if (kind === 'gate') {
        line(0, 17, 0, -15, '#8545bd', 2)
        line(0, 9, 0, -12, '#ffc8ff', 1)
      }
      break
    case 'crack':
    case 'magma':
      if (kind === 'magma') oval(0, 0, 22, 22, '#95263fbd')
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4
        const x = Math.cos(a), y = Math.sin(a)
        const dx = x * 10 - y * 4, dy = y * 10 + x * 4
        line(0, 0, dx, dy, '#471527', 3)
        line(dx, dy, x * 20, y * 20, '#471527', 2)
        line(1, 1, dx + 1, dy + 1, ember, 1)
        line(dx, dy, x * 20, y * 20, gold, 1)
      }
      break
    case 'powder':
      oval(0, 3, 17, 17, ink)
      oval(0, 3, 14, 14, '#bd3439')
      box(-6, -16, 12, 4, ink)
      line(0, -16, 8, -20, gold, 2)
      star(9, -19, 4, chalk)
      box(-2, -7, 4, 12, chalk)
      box(-2, 7, 4, 4, chalk)
      break
    case 'cloud':
      for (const [x, y, r] of [[0, -7, 14], [-10, 2, 12], [10, 2, 12], [0, 6, 14]]) {
        oval(x, y, r, r, '#692544')
        oval(x, y - 2, r - 1, r - 2, '#cf5539')
        oval(x - 2, y - 4, r - 4, r - 4, '#ffad48')
        oval(x - 2, y - 6, r - 6, r - 7, '#fff19b')
      }
      break
    case 'wave':
    case 'spout':
      for (let i = -4; i <= 4; i++) {
        const x = i * 4, h = kind === 'wave' ? 4 : 16 - Math.abs(i * 3)
        const top = 4 - h - 4 * Math.sin(i * 2.4)
        box(x - 1, top, 5, 16 - top, '#40bde9b3')
        oval(x, top, 4, 4, '#adfbff')
        oval(x - 1, top - 1, 3, 2, '#fff')
      }
      break
    case 'gulp':
    case 'pause':
      disk(22, 19, ink, '#362136e0')
      if (kind === 'pause') {
        box(-10, -11, 7, 22, gold)
        box(3, -11, 7, 22, gold)
      } else {
        for (let i = 0; i < 3; i++) line(-12 + i * 8, -8, -8 + i * 8, 3, chalk, 4)
      }
      break
    case 'judgment':
      for (let j = -20; j <= 20; j++) box(j, -23, 1, 46, Math.abs(j) < 6 ? '#fffec69e' : '#ffcc3233')
      star(0, 12, 10, chalk)
      break
    case 'bolt':
      line(-9, -18, 8, 15, ink, 3)
      line(-9, -18, 8, 15, '#f0d093', 2)
      line(-6, -12, -12, -14, '#ddfeff', 3)
      line(-6, -12, -3, -19, '#ddfeff', 3)
      line(1, 15, 10, 19, ink, 3)
      line(10, 19, 11, 9, ink, 3)
      line(3, 15, 10, 19, blue, 2)
      break
  }
}

export function paintMagic(brush: Brush, top: number) {
  const { ctx } = brush
  for (const kind of sigils) {
    ctx.save()
    ctx.translate(sigilX[kind] + sigilSize / 2, top + sigilSize / 2)
    paintSigil(brush, kind)
    ctx.restore()
  }
}
