import type { Race } from '../content/races.ts'
import type { pixels } from './pixels.ts'
import { propFrame, propHeight, propKinds, propTop, propWidth } from './prop-layout.ts'
import { closeScale } from './unit-sheet.ts'

type Ink = ReturnType<typeof pixels>
type Vertex = [number, number]

// Scan the faces on the inspection grid. Keep vertical edges crisp even on the smallest fixtures.
function face({ box }: Ink, color: string, ...points: Vertex[]) {
  const rows = points.map(p => p[1])
  for (let y = Math.min(...rows); y < Math.max(...rows); y++) {
    const cuts = []
    let [a, b] = points.at(-1)!
    for (const [x, h] of points) {
      if ((b <= y) !== (h <= y)) cuts.push(Math.round(a + (x - a) * (y + .5 - b) / (h - b)))
      a = x
      b = h
    }
    cuts.sort((a, b) => a - b)
    for (let i = 0; i < cuts.length; i += 2) box(cuts[i], y, cuts[i + 1] - cuts[i], 1, color)
  }
}

export function paintProps(brush: Ink, race: Race) {
  const { ctx, box, line, oval } = brush
  const ash = race === 'demons'
  const dark = ash ? '#392839' : '#443039'
  const wood = ash ? '#73414a' : '#94532f'
  const sun = ash ? '#b76550' : '#d59048'
  const rim = ash ? '#e2a568' : '#f7cb7e'
  const stone = ash ? '#615060' : '#827678'
  const light = ash ? '#a57b78' : '#cbb4a0'
  const cloth = ash ? '#b83735' : '#257490'
  const trim = ash ? '#f26932' : '#62b6bf'
  const flame = ash ? '#ff7a1d' : '#ffba39'
  const plane = (color: string, ...points: Vertex[]) => face(brush, color, ...points)
  function post(x: number, y: number, h: number) {
    box(x - 5, y - h, 11, h, dark)
    box(x - 4, y - h, 6, h - 2, wood)
    box(x - 4, y - h, 2, h - 4, sun)
    if (ash) plane(rim, [x - 5, y - h], [x, y - h - 10], [x + 5, y - h])
    else oval(x, y - h, 5, 2, rim)
  }
  function lamp() {
    post(0, 0, 65)
    oval(0, -2, 10, 4, stone)
    oval(0, -6, 9, 4, light)
    box(-6, -19, 13, 12, dark)
    box(-4, -18, 5, 10, sun)
    oval(0, -58, 14, 6, dark)
    oval(0, -61, 14, 5, sun)
    if (ash) {
      for (const d of [-1, 1]) plane(dark, [d * 4, -58], [d * 19, -71], [d * 18, -97], [d * 10, -77])
      plane(flame, [-12, -65], [-10, -91], [-3, -82], [4, -103], [12, -72], [7, -62], [-6, -61])
      plane('#ffe371', [-6, -64], [3, -84], [6, -64])
    } else {
      plane(dark, [-12, -60], [-17, -87], [17, -87], [12, -60])
      plane(flame, [-8, -63], [-12, -85], [11, -85], [8, -63])
      box(-8, -81, 8, 17, '#fff2a1')
      box(1, -84, 3, 21, wood)
      plane(cloth, [-21, -85], [0, -101], [21, -85], [0, -81])
      plane(trim, [-21, -85], [0, -101], [0, -81])
      oval(0, -101, 4, 3, rim)
    }
  }
  function sign() {
    post(0, 1, 65)
    for (const d of [-1, 1]) {
      const y = d < 0 ? -52 : -32
      plane(dark, [-18 * d, y - 10], [19 * d, y - 5], [31 * d, y + 6], [17 * d, y + 13], [-18 * d, y + 7])
      plane(wood, [-17 * d, y - 9], [18 * d, y - 4], [27 * d, y + 5], [16 * d, y + 10], [-17 * d, y + 5])
      line(-16 * d, y - 9, 18 * d, y - 4, sun, 3)
      line(-10 * d, y - 2, 13 * d, y + 2, rim, 3)
      box(d * 16, y + 1, 4, 4, ash ? flame : trim)
    }
  }
  function well() {
    oval(0, 0, 37, 17, dark)
    oval(0, -6, 36, 16, stone)
    for (let i = -3; i <= 3; i++) {
      const x = i * 10, y = Math.round(14 * Math.sqrt(1 - (x / 36) ** 2))
      box(x - 3, y - 17, 7, 11, i < 0 ? light : dark)
    }
    oval(0, -19, 37, 17, light)
    oval(0, -19, 28, 12, dark)
    oval(0, -16, 23, 8, ash ? '#d54024' : cloth)
    line(-14, -15, 5, -15, ash ? flame : trim, 3)
    post(-29, -13, 42)
    post(29, -13, 42)
    box(-35, -57, 70, 8, dark)
    box(-33, -57, 66, 3, sun)
    for (let i = -8; i < 9; i += 4) box(i, -59, 3, 12, rim)
    box(1, -49, 3, 28, wood)
    if (ash) return
    plane(cloth, [-40, -57], [0, -79], [41, -57], [0, -47])
    plane(trim, [-40, -57], [0, -79], [0, -47])
    line(-38, -57, 0, -47, rim, 3)
  }
  function stall() {
    post(-43, -4, 57)
    post(39, -5, 57)
    plane(wood, [-46, -26], [3, -11], [3, 15], [-46, -1])
    plane(dark, [3, -11], [44, -26], [44, 0], [3, 15])
    plane(sun, [-46, -26], [-4, -41], [44, -26], [3, -11])
    for (let i = 0; i < 6; i++) {
      const x = -30 + i * 11, h = -22 - Math.abs(i - 3) * 2
      oval(x, h, 6, 6, ash ? stone : i < 3 ? '#c4422c' : '#61883e')
      box(x - 3, h - 4, 4, 3, ash ? flame : '#ffcc51')
    }
    for (let i = 0; i < 8; i++) {
      const x = -56 + i * 14, y = -54 - Math.abs(i - 4) * 3, end = -54 - Math.abs(i - 3) * 3
      const peak = -94 + Math.abs(i - 4) * 7, next = -94 + Math.abs(i - 3) * 7
      plane(i % 2 ? rim : i < 4 ? trim : cloth, [x, peak], [x + 14, next], [x + 14, end], [x, y])
      plane(i % 2 ? sun : cloth, [x, y], [x + 14, end], [x + 14, end + 7], [x + 7, y + (ash ? 16 : 10)], [x, y + 7])
    }
    oval(0, -94, 5, 4, rim)
  }
  function fence() {
    for (const h of [15, 29]) {
      line(-38, -18 - h, 35, 18 - h, dark, 7)
      line(-38, -18 - h, 35, 18 - h, sun, 3)
    }
    for (const x of [-36, 0, 36]) post(x, x / 2 + 1, 35)
  }
  function cart() {
    line(12, -22, 46, -5, dark, 6)
    plane(dark, [-44, -41], [-6, -60], [36, -39], [-1, -20])
    for (const x of [-21, 0, 18]) {
      oval(x, -43, 13, 16, ash ? stone : rim)
      oval(x - 4, -48, 7, 7, ash ? flame : '#ffe3a2')
    }
    plane(wood, [-44, -41], [-1, -20], [-1, 1], [-41, -18])
    plane(dark, [-1, -20], [36, -39], [33, -17], [-1, 1])
    line(-44, -41, -2, -20, rim, 4)
    line(-2, -20, 33, -39, sun, 4)
    oval(-19, -8, 15, 19, dark)
    oval(-20, -9, 11, 14, sun)
    oval(-20, -9, 8, 11, wood)
    line(-26, -18, -15, 0, dark, 3)
    line(-27, -2, -14, -16, dark, 3)
    oval(-20, -9, 4, 5, rim)
  }
  function yard() {
    if (ash) {
      for (const x of [-20, 20]) post(x, -4, 25)
      oval(0, -4, 22, 10, dark)
      oval(0, -14, 25, 12, stone)
      oval(0, -15, 20, 8, '#d54024')
      for (const x of [-11, 0, 10]) plane(flame, [x - 6, -15], [x + 4, x ? -33 : -47], [x + 6, -15])
      box(-4, -26, 6, 10, '#ffe16c')
    } else {
      for (const x of [-13, 10]) {
        const y = x < 0 ? -9 : 0
        oval(x, y, 14, 7, dark)
        box(x - 14, y - 25, 29, 25, wood)
        box(x - 10, y - 24, 6, 24, sun)
        for (const h of [7, 20]) box(x - 14, y - h, 29, 4, dark)
        oval(x, y - 26, 14, 7, rim)
        oval(x, y - 26, 10, 4, sun)
        box(x + 2, y - 28, 5, 3, wood)
      }
    }
  }
  const paint = { lamp, sign, well, stall, fence, cart, yard }
  const width = propWidth * closeScale, height = propHeight * closeScale
  for (const kind of propKinds) {
    const { u, v } = propFrame({ x: 0, y: 0, kind })
    const empty = ctx.getImageData(u, v, width, height)
    if (empty.data.some(c => c)) throw new RangeError(`Occupied scenery frame for ${kind} at ${u}, ${v}`)
    ctx.save()
    ctx.translate(u + width / 2, v + propTop * closeScale)
    paint[kind]()
    ctx.restore()
  }
}
