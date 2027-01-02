import { projection } from '../world-core.ts'
import { broken, fang, horn, ledge, pillar, rubble, slab, wedge, type Stone } from './basalt-stones.ts'
import { grain } from './contour.ts'
import { footing } from './inferno.ts'
import { random, type brushes } from './pixels.ts'

// Keep the contact shadow and molten seams common to all three formations.
const stonePalettes = [
  ['#322132', '#402a3e', '#503244', '#643b49', '#7b454a', '#975550', '#bc7258'],
  ['#322132', '#3a2843', '#483049', '#5a394f', '#6f4250', '#885256', '#a96d5f'],
  ['#322132', '#452c39', '#56343f', '#6c3d43', '#854844', '#a3584a', '#cb7751'],
]
const heat = ['#88353b', '#ce5031', '#f78b38', '#ffbc65']

// Rasterize the authored faces directly on each sprite grid, with no antialiasing.
function facets(sprite: Stone, w: number, h: number) {
  const tones = new Int8Array(w * h).fill(-1)
  for (const [light, ...points] of sprite) {
    for (let y = 0; y < h; y++) {
      const row = (y + .5) * 100 / h
      const edges: number[] = []
      for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
        const a = points[j + 1], b = points[i + 1]
        if ((a > row) === (b > row)) continue
        const x = points[j] + (points[i] - points[j]) * (row - a) / (b - a)
        edges.push(Math.round(x * w / 100))
      }
      edges.sort((a, b) => a - b)
      for (let k = 0; k < edges.length; k += 2)
        tones.fill(light, y * w + edges[k], y * w + edges[k + 1])
    }
  }
  return tones
}

export function basaltBounds(radius: number) {
  return { half: radius + 1, top: Math.ceil(radius * 2.52) }
}

export function basaltGrove({ box }: Pick<ReturnType<typeof brushes>, 'box'>, x: number, y: number,
  radius: number, variant: number, scale: number) {
  const stone = stonePalettes[variant]
  const seed = 329 + radius * 71 + variant * 331
  const roll = random(seed)
  const noise = grain(seed)
  const r = radius * scale
  const bounds = basaltBounds(radius)
  const half = bounds.half * scale
  const stride = 2 * half
  const covered = new Uint8Array(stride * bounds.top * scale)
  footing(box, x, y, Math.round(r * .83), stone[0])

  function rock(sprite: Stone, center: number, base: number, width: number, height: number, seam: number) {
    const w = Math.round(width * r), h = Math.round(height * r)
    const left = Math.round(center * r - w / 2), bottom = Math.round(base * r)
    const tones = facets(sprite, w, h)
    for (let j = 0; j < h; j++) {
      const dy = bottom + h - j - 1
      const row = j * w
      let first = 0, last = w - 1
      while (first < w && tones[row + first] < 0) first++
      while (last >= 0 && tones[row + last] < 0) last--
      if (first > last) continue
      const start = dy * stride + half + left
      // A sliver of molten rock is visible only where the new slab overlaps another.
      const rise = (h - j) / h
      const edge = seam > 0 ? last : first
      const direction = Math.sign(seam)
      const glow = (Math.abs(seam) - rise) * (.14 * w + 1.6 * scale) * (1 + .6 * noise(center * 7, rise * 13))
      for (let d = 1; d <= glow && covered[start + edge + direction * d]; d++) {
        const light = Math.floor(heat.length * (1 - (d - .5) / glow))
        box(x + left + edge + direction * d, y - dy, 1, 1, heat[light])
      }
      for (let i = first; i <= last; i++) {
        const face = tones[row + i]
        if (face < 0) continue
        const dx = left + i
        const vein = noise((dx + dy * .33) / (scale * 2.4), dy / (scale * 3.8))
        const fleck = noise(dx / scale, dy / scale)
        const light = Math.round(face + .94 * rise - .59 + .71 * vein + .22 * fleck)
        const color = face < stone.length ? stone[Math.max(0, Math.min(stone.length - 1, light))] : heat[face - stone.length]
        box(x + dx, y - dy, 1, 1, color)
        covered[start + i] = 1
      }
    }
  }

  const height = 2.06 + roll(27) / 100
  const edge = .48 + roll(14) / 100
  if (variant === 0) {
    rock(fang, -.38, .32, .78, height * .71, 0)
    rock(horn, .04, .2, 1.22, height, 0)
    rock(pillar, .55, .19, .69, height * .62, -.53)
  } else if (variant === 1) {
    rock(horn, .39, .31, .76, height * .82, 0)
    rock(broken, -.14, .2, 1.17, height, 0)
    rock(fang, -.61, .18, .64, height * .48, .55)
  } else {
    rock(pillar, .32, .26, .85, height * .79, 0)
    rock(fang, -.1, .2, 1.12, height, 0)
    rock(broken, -.57, .18, .72, height * .58, .48)
  }
  rock([wedge, ledge, slab][variant], -edge, .12, .85, .68 + roll(29) / 100, .78)
  rock([slab, pillar, wedge][variant], edge, .13, .86, .67 + roll(37) / 100, -.8)
  rock([ledge, wedge, broken][variant], (roll(19) - 9) / 100, .04, .74, .44 + roll(35) / 100, variant === 1 ? .78 : -.81)
  for (let i = -3; i <= 3; i++) {
    const u = i * .26 + (roll(11) - 5) / 100
    const rise = projection * (1 - Math.sqrt(1 - u * u))
    rock(rubble[roll(rubble.length)], u, rise, .21 + roll(23) / 100, .1 + roll(17) / 100, 0)
  }
}
