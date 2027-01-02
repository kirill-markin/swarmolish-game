import type { Tuft } from './ambient-patches.ts'
import { mix } from '../generation/campaign-base.ts'
import type { Grain } from './contour.ts'
import { pixels } from './pixels.ts'
import { surface } from './surface.ts'

// Each stamp is drawn on the 4× grid, anchored just above its contact shadow.
// A worker only rasterizes stamps it actually encounters.
function stamp(colors: string, ...rows: string[]) {
  let sprite: OffscreenCanvas | undefined
  return (ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, scale: number) => {
    if (!sprite) {
      const palette = ['30203342', ...colors.split(' ')]
      const art = pixels(Math.max(...rows.map(row => row.length)), rows.length)
      for (const [j, row] of rows.entries()) {
        for (let i = 0; i < row.length; i++) {
          if (row[i] !== '.') art.box(i, j, 1, 1, '#' + palette[Number(row[i])])
        }
      }
      sprite = art.canvas
    }
    const w = Math.round(sprite.width * scale / 4), h = Math.round(sprite.height * scale / 4)
    ctx.drawImage(sprite, Math.round(x - w / 2), Math.round(y - h + scale / 2), w, h)
    return { w, h }
  }
}

const coal = '422939 62343c 93524c d65e32 fca746'
const stump = stamp(coal,
  '......21....3',
  '......321..21',
  '.....33222211',
  '.....32431121',
  '.2...22111111',
  '.32..23121121..2',
  '..32223121111.21',
  '...122212111121',
  '....2311211111',
  '...232121124112',
  '..321112112311110',
  '.21100443111111000',
  '...00000111000420',
  '......0000000')
const bone = stamp('7d514d b6856c d9b388 f1d29b',
  '.........444',
  '........43234',
  '.......443123',
  '..34.4432111',
  '.443332100',
  '..333110',
  '.431110',
  '.32100',
  '..000')
const shell = stamp('a97250 d28e62 eec699 fff0c0',
  '....444.34',
  '..443434433',
  '.43343433223',
  '.34334322332',
  '..23332322100',
  '...1222211000',
  '....3321000',
  '.....000')
const conch = stamp('9b6645 c39067 ebbb90 ffe7be',
  '......44',
  '...443433',
  '.4334332323',
  '3323222333300',
  '..0112211000',
  '.....0000')
const mushroom = stamp('743e28 b54b26 e88236 ffe6ac be934f',
  '....33333',
  '..33443322',
  '.3433333422',
  '.3322222221....33',
  '11211111111..34332',
  '...14451....3333422',
  '....445.....1111111',
  '...044510.....451',
  '..005551000..04510',
  '....000000000055100',
  '.............00000')
const reed = stamp('385349 668446 9eab45 cfca60 955227 c4823d',
  '...........65',
  '....65.....55',
  '....55....55',
  '....55....55..4',
  '3....3....3..3',
  '.3...3..4.2..3',
  '.43..3..3.2.3...33',
  '..32.2.33.233.43',
  '...322.32.23.32',
  '....3112122132',
  '..2111211111200',
  '....00000000000')
const fern = stamp('3e6334 558232 7ea43c acc753',
  '.....44',
  '......43...43',
  '..433.33..432',
  '44.332.32432..43',
  '.3322223322.4332',
  '...33122123321',
  '....23212211000',
  '......00111000')
const cactus = stamp('666136 637039 889443 bac05f b95530 ef9849',
  '......665',
  '.....43335',
  '....443322',
  '....433322...33',
  '....432322..432',
  '.33.433322..432',
  '.432432322.3322',
  '.4324333233322',
  '.433333322222',
  '..22232322',
  '....433322',
  '....232321.',
  '..00122211000',
  '....0000000000')
const twig = stamp('88583b ad7545 d59957 edc574',
  '.......3',
  '...44..3....34',
  '....33.3...3',
  '.3...32.3.22..4',
  '..32.22.322.33',
  '...2332232232',
  '.....2212121',
  '......1211000',
  '...00001100000')
const ice = stamp('849aae afc7d7 dcebf0 fffff7',
  '.......4',
  '......433',
  '...4..432..44',
  '...43.432.432',
  '...432322432',
  '..444322221000',
  '...3311111000',
  '.....000000')
const ember = stamp(coal, '..32', '.3221..45', '2111143200', '.000000000')

type Stamp = ReturnType<typeof stamp>
function cluster(colors: string, rare: Stamp[]) {
  const common = [
    stamp(colors, '.43', '3210', '.000'),
    stamp(colors, '...443', '.433321', '322211100', '.0000000'),
    stamp(colors, '..43', '.321....33', '.11000.32110', '...00...000'),
    stamp(colors, '...443333', '.33322211', '2211110000', '..00000'),
  ]
  return { common, rare }
}

const accents: Record<number, ReturnType<typeof cluster>> = {
  [surface.ash]: cluster(coal, [ember, stump, ember, bone]),
  [surface.basalt]: cluster(coal, [ember]),
  [surface.forest]: cluster('415426 607937 899c39 b1bd51', [mushroom, fern]),
  [surface.marsh]: cluster('405b4e 526449 848649 b2b47a', [reed, fern]),
  [surface.straw]: cluster('83633c a78144 c4ad5b dfd176', [twig]),
  [surface.desert]: cluster('89603e ab7e4f ce9e5d e9c481', [cactus, twig]),
  [surface.loam]: cluster('704433 97603b b97d46 ce975c', [twig, bone]),
  [surface.snow]: cluster('96a8b9 b4cad7 dce8ea f6f9ee', [ice]),
  [surface.sand]: cluster('957354 b7946a d7b382 edd398', [shell, conch]),
  [surface.bank]: cluster('4c3b36 755a4a 998066 b59f79', [reed, shell]),
}

export function groundAccents(ctx: OffscreenCanvasRenderingContext2D, left: number, top: number, scale: number,
  seed: number, noise: Grain, materialAt: (x: number, y: number) => number, tufts: Tuft[]) {
  const right = left + ctx.canvas.width / scale, bottom = top + ctx.canvas.height / scale
  for (let row = Math.floor((top - 6) / 9); row * 9 < bottom + 6; row++) {
    for (let col = Math.floor((left - 6) / 16); col * 16 < right + 6; col++) {
      const hash = mix(seed ^ Math.imul(col, 633911) ^ Math.imul(row, 1680353))
      const x = col * 16 + (hash & 63) / 4, y = row * 9 + ((hash >>> 6) % 36) / 4
      const material = materialAt(x, y)
      const group = accents[material]
      if (!group || noise(x / 23, y / 12) + (hash >>> 24) / 400 < .28) continue
      const special = (hash >>> 14) % (material === surface.sand || material === surface.bank ? 6 : 17) === 0
      const count = 1 + ((hash >>> 11) % 3)
      for (let i = 0; i < count; i++) {
        const n = mix(hash + i)
        const a = i ? x + (i === 1 ? -1 : 1) * (1.75 + (n & 7) / 4) : x
        const b = i ? y + ((n >>> 5 & 15) - 7) / 4 : y
        if (i && materialAt(a, b) !== material) continue
        const choices = !i && special ? group.rare : group.common
        const draw = choices[(n >>> 9) % choices.length]
        const u = (a - left) * scale, v = (b - top) * scale
        const { w, h } = draw(ctx, u, v, scale)
        if (scale === 4 && (draw === reed || draw === fern || draw === twig))
          tufts.push({ x: Math.round(u), y: Math.round(v), radius: Math.ceil(w / 2) + 2, height: h - 2, hash: n })
      }
    }
  }
}
