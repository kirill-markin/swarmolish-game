import { interpolate } from '../contour.ts'
import { projection } from '../world.ts'
import type { brushes, random } from './pixels.ts'

type Ink = Pick<ReturnType<typeof brushes>, 'box'>
type Profile = readonly (readonly [height: number, radius: number])[]
type Bough = {
  x: number, y: number, z: number, width: number, depth: number, height: number
  profile: Profile, twist: number, tint: number
}
type Vertex = { x: number, y: number, depth: number, light: number }

const lift = Math.sqrt(1 - projection ** 2)
const angles = Array.from({ length: 13 }, (_, i) => {
  const phase = i * Math.PI / 6
  return { phase, cos: Math.cos(phase), sin: Math.sin(phase) }
})
const rounded: Profile = [[0, 0], [.12, .62], [.29, .91], [.49, 1], [.72, .88], [.90, .54], [1, 0]]
const skirt: Profile = [[0, 0], [.06, .65], [.18, 1], [.35, .89], [.63, .54], [.84, .25], [1, 0]]
const branches: Profile = [[0, 0], [.05, .6], [.13, 1], [.28, .74], [.53, .42], [.85, .17], [1, 0]]
const oakColors = [
  ['#173d38', '#22513b', '#437945', '#58903f', '#76a644'],
  ['#193c3f', '#245345', '#397e4e', '#509451', '#69a956'],
]
const pineColors = ['#263e38', '#304d3d', '#507046', '#638448', '#7d9950']

// Match the three crown tints of the close views at sprite build time.
function crown(colors: string[], variant: number) {
  if (variant === 1) return colors
  return colors.map(hex => {
    const rgb = parseInt(hex.slice(1), 16)
    const r = rgb >> 16, g = rgb >> 8 & 255, b = rgb & 255
    const tint = variant === 0 ? [r * 1.14 + g * .098, g * 1.06, b * .89] : [r * .79, g * .96, b * 1.07 + g * .155]
    return '#' + tint.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')
  })
}

// Project each horizontal ring at the map's tilt, carrying the light and camera depth across its faces.
function mesh({ x, y, z, width, depth, height, profile, twist, tint }: Bough): Vertex[][] {
  return profile.map(([rise, r], i) => {
    const [low, wide] = profile[Math.max(0, i - 1)]
    const [high, narrow] = profile[Math.min(profile.length - 1, i + 1)]
    const normalZ = (wide - narrow) / ((high - low) * height)
    const pz = z + rise * height
    return angles.map(({ phase, cos, sin }) => {
      const edge = r * (1 + .11 * Math.sin(phase * 3 + twist + rise * 2))
      const px = x + edge * width * cos, py = y + edge * depth * sin
      const nx = r ? cos / width : 0, ny = r ? sin / depth : 0
      return {
        x: px, y: py * projection - pz * lift, depth: py * lift + pz * projection,
        light: (-.52 * nx - .39 * ny + .75 * normalZ) / Math.hypot(nx, ny, normalZ) + tint,
      }
    })
  })
}

function canopy({ box }: Ink, x: number, y: number, width: number, top: number, boughs: Bough[], colors: string[], seed: number) {
  const half = width / 2
  const shade = new Float32Array(width * top)
  const depth = new Float32Array(shade.length).fill(-Infinity)

  function facet(a: Vertex, b: Vertex, c: Vertex) {
    const abx = b.x - a.x, aby = b.y - a.y, acx = c.x - a.x, acy = c.y - a.y
    const area = abx * acy - aby * acx
    if (Math.abs(area) < .001) return
    const left = Math.max(-half, Math.floor(Math.min(a.x, b.x, c.x)))
    const right = Math.min(half, Math.ceil(Math.max(a.x, b.x, c.x)))
    const from = Math.max(-top, Math.floor(Math.min(a.y, b.y, c.y)))
    const to = Math.min(0, Math.ceil(Math.max(a.y, b.y, c.y)))
    for (let py = from; py < to; py++) {
      for (let px = left; px < right; px++) {
        const dx = px + .5 - a.x, dy = py + .5 - a.y
        const u = (dx * acy - dy * acx) / area, v = (abx * dy - aby * dx) / area
        const w = 1 - u - v
        if (u < 0 || v < 0 || w < 0) continue
        const at = (py + top) * width + px + half
        const near = w * a.depth + u * b.depth + v * c.depth
        if (near <= depth[at]) continue
        depth[at] = near
        shade[at] = w * a.light + u * b.light + v * c.light
      }
    }
  }

  for (const bough of boughs) {
    const rings = mesh(bough)
    for (let i = 1; i < rings.length; i++) {
      const lower = rings[i - 1], upper = rings[i]
      for (let j = 1; j < angles.length; j++) {
        facet(lower[j - 1], lower[j], upper[j])
        facet(lower[j - 1], upper[j], upper[j - 1])
      }
    }
  }

  const leaves = (x: number, y: number) => {
    const n = Math.imul(x + seed, 374761393) ^ Math.imul(y, 668265263)
    return ((Math.imul(n ^ n >>> 13, 1274126177) >>> 24) / 128) - 1
  }
  for (let row = 0; row < top; row++) {
    for (let col = 0; col < width; col++) {
      const i = row * width + col
      if (depth[i] === -Infinity) continue
      const grain = 1.2 * interpolate((col + row * .25) / 3.4, row / 3, leaves)
      const right = col + 1 < width ? depth[i + 1] : -Infinity
      const bottom = row + 1 < top ? depth[i + width] : -Infinity
      const edge = (right === -Infinity || bottom === -Infinity) && shade[i] < .28
      const overlap = Math.max(right, bottom) > depth[i] + 2.2
      const volume = 2.6 + shade[i] * 3.6 + grain - .85 * Number(edge || overlap)
      const tone = volume < 1 ? 0 : volume < 2.6 ? 1 : volume < 4.3 ? 2 : volume < 5.8 ? 3 : 4
      box(x + col - half, y + row - top, 1, 1, colors[tone])
    }
  }
}

export const bark = ['#402d2a', '#54352c', '#6e432e', '#875233', '#a5683a']
// The first two rows stretch to shade the shaft. The nearest root ends at the ground anchor.
const trunks = [
  ['.321.', '.431.', '34321', '.32..'],
  ['..34310..', '..34321..', '.334321..', '332432321', '.13421.10', '...32....'],
  [
    '..2332210..',
    '..3443210..',
    '..3443221..',
    '.334432211.',
    '33244322321',
    '21.44311110',
    '...321.....',
  ],
  [
    '..233332110..',
    '..234432110..',
    '..334433210..',
    '.33344332210.',
    '332344232221.',
    '21.3442112321',
    '...4431..110.',
    '...4321......',
  ],
  [
    '...23333222110...',
    '...23343322110...',
    '...23443332210...',
    '...33444332210...',
    '..333443332221...',
    '.33324432332221..',
    '33223443213222321',
    '21..444321.123210',
    '....44321...110..',
    '....33221........',
  ],
  [
    '....2233332221110....',
    '....2333433221110....',
    '....2334433222110....',
    '....2344433322110....',
    '....3344433322210....',
    '...333344333222110...',
    '..33323443233222210..',
    '.333223443213322221..',
    '332211444321223222321',
    '.11..3444321.12232110',
    '.....444321...1110...',
    '.....433221..........',
  ],
]

function trunk({ box }: Ink, x: number, y: number, height: number, radius: number) {
  const rows = trunks[Math.max(1, Math.min(radius, trunks.length)) - 1]
  const left = x - Math.floor(rows[0].length / 2)
  for (let dy = 0; dy <= height; dy++) {
    const row = rows[Math.max(dy < height * .38 ? 1 : 0, rows.length - 1 - dy)]
    for (let i = 0; i < row.length; i++) {
      if (row[i] !== '.') box(left + i, y - dy, 1, 1, bark[Number(row[i])])
    }
  }
}

export function paintOak(brush: Ink, x: number, y: number, r: number, roll: ReturnType<typeof random>, width: number, top: number, variant: number) {
  trunk(brush, x, y, r, Math.round(r / 6.8))

  const spin = roll(628) / 100
  const boughs: Bough[] = [{
    x: 0, y: 0, z: .72 * r, width: .84 * r, depth: .77 * r, height: 1.72 * r,
    profile: rounded, twist: spin, tint: -.04,
  }]
  for (let i = 0; i < 4; i++) {
    const angle = spin + i * Math.PI / 2 + roll(25) / 100
    const reach = r * (.40 + roll(16) / 100)
    const z = i === 0 ? 1.40 * r : (.72 + roll(60) / 100) * r
    boughs.push({
      x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, z,
      width: r * (.45 + roll(9) / 100), depth: .53 * r, height: r * (1.05 + roll(35) / 100),
      profile: rounded, twist: angle, tint: (roll(25) - 12) / 100,
    })
  }
  canopy(brush, x, y, width, top, boughs, crown(oakColors[roll(oakColors.length)], variant), roll(4096))
}

export function paintPine(brush: Ink, x: number, y: number, size: number, lean: number, width = 24, top = 23) {
  trunk(brush, x, y, size, Math.round(size / 15))
  const mature = size > 16
  const tiers = mature ? [.48, 1.08, 1.62, 2.14] : [.52, 1.36, 2.11]
  const tip = tiers[tiers.length - 1] + 1.52
  const rise = Math.min(mature ? 1 + lean * .10 : 1, (top - 2) / (size * tip * lift))
  const boughs = tiers.map((z, i) => {
    const taper = 2 * i / (tiers.length - 1)
    return {
      x: lean * (i + 1) * (mature ? size * .05 : .65), y: (taper - 1) * size * .09, z: z * size * rise,
      width: (1 - taper * .235) * size, depth: (.95 - taper * .22) * size,
      height: (1.68 - taper * .08) * size * rise, profile: mature ? branches : skirt, twist: lean + i * 2,
      tint: mature ? (taper - 1) * .12 + lean * .05 : taper * .04,
    }
  })
  canopy(brush, x, y, width, top, boughs, crown(pineColors, lean + 1), size * 17 + lean)
}
