import type { Point } from './upgrade-trees/definition.ts'

type Stop = readonly [x: number, y: number, radius?: 7 | 10 | 23 | 34]
type Path = (from: number, ...stops: Stop[]) => number

// Each path starts at an existing node and returns its tip for the next fork.
// Coordinates run outward from the wizard along the sector's local x axis.
function technocrats(path: Path) {
  const root = path(0, [246, 0, 23])
  path(root, [246, -48], [268, -70], [298, -70])
  path(root, [246, 48], [268, 70], [298, 70])
  const fork = path(root, [321, 0], [349, -28], [403, -28, 23])
  path(fork, [403, -76], [403, -107], [381, -129], [351, -129])
  path(fork, [450, -28], [480, -28], [502, -6], [502, 24])
  const top = path(fork, [442, -67], [442, -119], [472, -149], [530, -149, 23])
  path(top, [530, -102], [552, -80], [582, -80])
  path(top, [562, -181], [598, -181], [620, -203], [620, -233])
  const right = path(top, [639, -149], [671, -181], [740, -181, 23])
  path(right, [740, -230], [740, -261], [762, -283], [792, -283])
  path(right, [788, -181], [818, -181], [841, -204])
  path(right, [707, -214], [677, -214], [656, -235])
  const lower = path(root, [333, 43], [333, 98], [359, 124], [420, 124, 23])
  path(lower, [420, 76], [420, 46], [398, 24])
  path(lower, [454, 158], [484, 158], [506, 180])
  const bay = path(lower, [492, 124], [520, 96], [580, 96, 23])
  path(bay, [580, 145], [580, 175], [602, 197], [632, 197])
  path(bay, [628, 96], [658, 96], [680, 74])
  const end = path(bay, [635, 151], [700, 151, 23])
  path(end, [700, 202], [700, 232], [678, 254])
  path(end, [748, 151], [778, 151], [800, 173], [800, 203])
  path(end, [738, 189], [738, 219], [760, 241])
  const core = path(bay, [580, 22], [608, -6], [674, -6], [708, -40], [792, -40, 34])
  path(core, [792, -103], [814, -125], [844, -125])
  path(core, [792, 22], [792, 52], [770, 74], [740, 74])
  path(core, [854, -40, 10])
  path(core, [744, 8, 10])
}

function insects(path: Path) {
  const root = path(0, [242, 0, 23])
  const fork = path(root, [350, 0, 23])
  const hive = path(fork, [478, 0, 23])
  const crown = path(hive, [606, 0], [670, 0], [786, 0, 34])
  for (const s of [-1, 1]) {
    path(root, [266, s * 42], [250, s * 70], [218, s * 70])
    path(fork, [326, s * 42], [342, s * 70], [358, s * 98])
    const pod = path(fork, [414, s * 112, 23])
    path(pod, [385, s * 143, 10])
    path(pod, [438, s * 70], [422, s * 42])
    path(hive, [526, s * 42], [558, s * 42], [574, s * 70], [558, s * 98])
    path(hive, [478, s * 56], [494, s * 84])
    const wing = path(pod, [526, s * 112], [558, s * 168, 23])
    path(wing, [510, s * 168], [494, s * 140], [462, s * 140])
    path(wing, [582, s * 210], [614, s * 210], [630, s * 182])
    path(wing, [582, s * 126], [614, s * 126], [598, s * 98], [614, s * 70])
    const cell = path(crown, [754, s * 56], [690, s * 56], [658, s * 112, 23])
    path(cell, [706, s * 112], [722, s * 140], [706, s * 168])
    path(cell, [658, s * 168], [674, s * 196], [706, s * 196], [722, s * 224], [706, s * 252])
    path(crown, [818, s * 56], [850, s * 56], [866, s * 84], [850, s * 112])
    path(crown, [786, s * 94], [770, s * 122], [786, s * 150], [770, s * 178])
  }
}

function undead(path: Path) {
  const jaw = path(0, [244, 0, 23])
  path(jaw, [240, -46], [255, -72], [281, -84])
  path(jaw, [265, 40], [288, 58], [318, 61])
  const neck = path(jaw, [355, -18, 23])
  path(neck, [342, -62], [347, -91], [365, -114], [392, -127])
  path(neck, [380, -59], [406, -76])
  path(neck, [357, 33], [365, 65], [389, 89], [420, 99])
  const spine = path(neck, [462, -9, 23])
  path(spine, [454, -56], [461, -89], [478, -117], [503, -138], [534, -148])
  path(spine, [486, -52], [507, -78], [536, -90])
  path(spine, [457, 42], [465, 81], [485, 115], [515, 140], [550, 152])
  path(spine, [497, 29], [512, 61], [543, 78])
  const ribs = path(spine, [578, 14, 23])
  const back = path(ribs, [692, 20, 23])
  for (const s of [-1, 1]) {
    const tip = path(ribs, [584, s * 68], [596, s * 110], [620, s * 149], [660, s * 180, 23])
    path(tip, [704, s * 203], [736, s * 212], [766, s * 210], [793, s * 196])
    path(tip, [654, s * 228], [677, s * 249], [707, s * 259])
    path(tip, [598, s * 182], [574, s * 205])
    path(back, [692, s * 74], [705, s * 112], [731, s * 141], [766, s * 152])
    path(back, [651, s * 52], [652, s * 88], [669, s * 121])
  }
  const tail = path(back, [810, -8, 34])
  path(tail, [790, -71], [797, -104], [819, -129], [850, -141])
  path(tail, [814, 58], [829, 88], [855, 108])
  path(tail, [869, -8, 10])
}

function magic(path: Path) {
  const root = path(0, [243, 0, 23])
  path(root, [226, -46], [245, -70], [275, -75], [300, -56])
  path(root, [239, 50], [259, 73], [291, 80])
  const inner = path(root, [333, 19], [408, 5, 23])
  path(inner, [370, 45], [368, 76], [389, 101], [421, 106], [445, 83])
  path(inner, [417, -43], [394, -65], [365, -58], [355, -30])
  const upper = path(inner, [457, -54], [521, -97, 23])
  path(upper, [480, -129], [449, -137], [417, -130], [390, -112])
  path(upper, [510, -148], [531, -173], [563, -184], [595, -178])
  const outer = path(upper, [596, -122], [683, -121, 23])
  path(outer, [661, -169], [663, -203], [687, -230], [721, -241], [757, -234])
  path(outer, [719, -157], [750, -166], [781, -160], [805, -139])
  path(outer, [633, -87], [601, -81], [571, -72])
  const orbit = path(inner, [488, 18], [572, 6, 23])
  path(orbit, [624, -11], [656, -40], [693, -51], [728, -36])
  path(orbit, [581, 57], [608, 76], [640, 75], [662, 53], [660, 22])
  path(orbit, [533, -32], [503, -28])
  const lower = path(inner, [490, 73], [548, 136, 23])
  path(lower, [503, 153], [471, 144], [449, 123])
  path(lower, [587, 175], [620, 191], [659, 191], [692, 176])
  path(lower, [552, 194], [579, 218], [609, 231])
  const curl = path(lower, [621, 128], [709, 97, 23])
  path(curl, [756, 113], [777, 138], [774, 170], [748, 192])
  path(curl, [707, 46], [724, 19], [754, 9])
  path(curl, [676, 136], [643, 152])
  const end = path(outer, [760, -109], [819, -46, 34])
  path(end, [832, 21], [824, 55], [799, 78], [764, 82])
  path(end, [871, -10], [877, 23], [873, 56], [860, 86], [836, 110])
  path(end, [855, -101, 10])
}

const shapes = new Map(Object.entries({ technocrats, insects, undead, magic }))

export function futureBranch(id: string) {
  const draw = shapes.get(id)
  if (!draw) return
  const nodes: { at: Point, radius: number }[] = [{ at: [200, 0], radius: 7 }]
  const edges: { from: number, to: number }[] = []
  draw((parent, ...stops) => {
    let from = parent
    for (const [x, y, radius] of stops) {
      const to = nodes.length
      // Narrow the 45° templates to leave clearance for node edges in a 40° sector.
      nodes.push({ at: [x, y * .85], radius: radius ?? 7 })
      edges.push({ from, to })
      from = to
    }
    return from
  })
  return { nodes, edges }
}
