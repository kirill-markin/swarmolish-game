import { segmentIndex, type Segment } from '../generation/world-grid.ts'
import { mix } from '../random.ts'
import { siteMaterial, siteSpec, type Level } from '../world.ts'
import { materialId } from '../content/materials.ts'

const homes = ['house', 'hut', 'cottage', 'lodge'] as const
const styles = new WeakMap<Level, Uint16Array>()

// Keep the choice independent of the viewport, damage and surviving neighbors.
export function homeStyles(level: Level): Uint16Array {
  const cached = styles.get(level)
  if (cached) return cached
  const codes = new Uint16Array(level.buildings.length + level.towers.length)
  const nearby = segmentIndex<Segment & { model: number, roof: number }>([], 125, 125)
  for (let i = 0; i < codes.length; i++) {
    const site = i < level.buildings.length ? level.buildings[i] : level.towers[i - level.buildings.length]
    const { art } = siteSpec(level, i)
    const model = art === 'market' ? homes.length : homes.findIndex(kind => kind === art)
    if (model < 0 || siteMaterial(level, i) !== materialId.wood) continue
    const { x, y } = site
    const key = mix(level.seed ^ Math.imul(Math.round(x), 317) ^ Math.round(y))
    let used = 0
    for (const other of nearby(x, y)) {
      if (other.model === model && (other.a.x - x) ** 2 + (other.a.y - y) ** 2 < 125 ** 2) used |= 1 << other.roof
    }
    let roof = key % 5
    while (used !== 0b11111 && (used & (1 << roof))) roof = (roof + 1) % 5
    nearby.add({ a: site, b: site, radius: 0, model, roof })
    const group = art === 'market' ? 10 + Number(level.race === 'demons') : model + (level.race === 'demons' ? homes.length : 0)
    codes[i] = 1 + group * 45 + roof * 9 + Math.floor(key / 5) % 9
  }
  styles.set(level, codes)
  return codes
}

// RGB multipliers of the original lightness, then the strength of the dye.
type Vector = readonly [number, number, number, number]
type Palette = readonly [Vector, Vector, Vector, Vector, Vector]
const original: Vector = [0, 0, 0, 0]
const tiles: Palette = [original, [1.32, .43, .56, .9], [1.6, .86, .4, .94], [.68, .99, .63, .93], [.68, .83, 1.07, .94]]
const straw: Palette = [original, [1.35, .72, .3, .7], [1.47, 1.18, .7, .8], [1.06, .83, .4, .83], [1.22, .89, .57, .87]]
const infernal: Palette = [original, [.63, .58, .77, .92], [1.63, .75, .37, .88], [.98, .83, .91, .86], [1.08, .5, 1.19, .9]]
const ash: Palette = [original, [1.22, .45, .26, .8], [1.53, .97, .44, .9], [1.12, .76, .64, .8], [1.18, .49, .52, .81]]
const shingles: Palette = [original, tiles[1], tiles[2], [1.55, .62, .43, .93], tiles[4]]

// Native eave center, bottom, slope and roof start. The color masks are
// dot products against premultiplied RGBA, so they also work on fading edges.
type Finish = { eaves: Vector, roof: Vector, trim: Vector, colors: Palette }
const blue: Vector = [-1, 0, 1, -.025]
const crimson: Vector = [.08, -1, 1, -.052]
const metal: Vector = [-.92, 0, 1, -.005]
const finishes: Record<Level['race'], Record<typeof homes[number], Finish>> = {
  humans: {
    house: { eaves: [72, 104, .5, 0], roof: [.39, -1, .53, -.036], trim: blue, colors: tiles },
    hut: { eaves: [78, 104, .5, 0], roof: [1, 0, -1, -.2], trim: [.46, -1, .35, -.03], colors: tiles },
    cottage: { eaves: [36, 52.5, .15, 0], roof: [1, 0, -1, -.22], trim: blue, colors: straw },
    lodge: { eaves: [46, 53, .5, 0], roof: [-.74, 1, -.32, -.015], trim: blue, colors: shingles },
  },
  demons: {
    house: { eaves: [74, 105, .5, 0], roof: crimson, trim: metal, colors: infernal },
    hut: { eaves: [78, 111, .46, 72], roof: crimson, trim: metal, colors: infernal },
    cottage: { eaves: [36, 54.2, .14, 0], roof: [1, 0, -1.65, -.19], trim: metal, colors: ash },
    lodge: { eaves: [39, 51, .5, 0], roof: [-.54, .1, 1, -.021], trim: metal, colors: infernal },
  },
}

// Groups 8 and 9 fit below half a style step, preserving the resident pose on rounding.
export function residentDye(race: Level['race'], slot: number) {
  return (1 + (8 + Number(race === 'demons')) * 45 + slot % 5 * 9 + 3 + slot % 3) / 1024
}

const cloth: Palette = [original, [1.53, .58, .54, .96], [.75, .81, 1.48, .98], [1.56, 1.15, .41, .98], [.6, 1.25, .75, .95]]
const textiles: Finish[] = [
  { eaves: [16, 32, 0, 0], roof: [-1, 0, 1, -.02], trim: [-.66, 0, 1, -.035], colors: cloth },
  { eaves: [16, 32, 0, 11], roof: [-.54, 0, 1, -.025], trim: original, colors: cloth },
  { eaves: [36, 76, 0, 0], roof: [-1, 1, 0, -.035], trim: [0, -1, 1, -.035], colors: cloth },
  { eaves: [36, 49, .31, 23], roof: [.06, -1, 1, -.046], trim: [.38, -1, .12, -.014], colors: infernal },
]

export function uploadHomeColors(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const models = [...homes.map(kind => finishes.humans[kind]), ...homes.map(kind => finishes.demons[kind]), ...textiles]
  function upload(name: string, rows: Vector[]) {
    gl.uniform4fv(gl.getUniformLocation(program, name), rows.flat())
  }
  upload('eaves', models.map(m => m.eaves))
  upload('roofMask', models.map(m => m.roof))
  upload('trimMask', models.map(m => m.trim))
  upload('roofs', models.flatMap(m => m.colors))
  upload('patina', [
    [.88, .91, 1.08, 0], [1.05, .93, .82, 0], [.98, 1.04, .94, 0],
    [.86, .88, .94, 0], [.96, .98, .93, 1],
  ])
  upload('trim', [
    original, [.55, 1.14, 1, .9], [1.23, .62, .98, .93],
    original, [1.42, .89, .52, .78], [1.1, .65, 1.39, .75],
    original, [.71, 1.01, 1.22, .76], [1.24, .81, .61, .8],
  ])
}
