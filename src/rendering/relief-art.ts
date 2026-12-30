import { mix } from '../generation/campaign-base.ts'
import { surface } from './surface.ts'

type Profile = [x: number, y: number, depth: number][]
type Point = [number, number]
export type Polygon = (points: Point[], color: number, alpha: number, roughness: number, weathered?: boolean) => void

const rifts: Profile[] = [
  [[-86, 8, 0], [-60, 5, 1.3], [-56, 7, .6], [-44, 5, 1.6], [-34, -1, 3.8], [-29, 0, 3.4],
    [-22, -2, 7], [-12, -1, 8.5], [-5, 1, 6], [3, 0, 8], [9, -4, 4], [22, -6, 2], [27, -5, 2.4], [37, -3, 1], [58, -6, 0]],
  [[-62, -6, 0], [-49, -5, 1.2], [-38, -1, 1.6], [-28, -1, 4], [-12, 4, 3.8], [-8, 2, 7],
    [4, 2, 9], [7, 4, 7], [19, 5, 8], [29, 3, 5], [34, 0, 3], [46, -2, 1.4], [51, -6, 1], [73, -7, 0]],
  [[-84, -8, 0], [-72, -6, 1], [-69, -3, 1.2], [-54, -3, 2.4], [-41, 2, 5], [-32, 2, 3], [-18, 4, 1.8],
    [-12, 4, 3], [3, 0, 6], [9, 1, 9], [32, -2, 6], [40, -6, 3], [51, -6, 1.5], [58, -4, .8], [82, -8, 0]],
]
const turf: Profile = [
  [-60, 6, 0], [-53, 3, 2], [-42, 2, 3], [-39, 4, 2], [-31, 3, 3], [-23, -1, 7], [-13, -2, 8],
  [-4, -3, 9], [8, -1, 7], [15, 1, 8], [25, -1, 6], [29, -3, 4], [43, -2, 2], [56, -5, 0],
]
const wash: Profile = [
  [-77, 7, 0], [-61, 5, 2], [-55, 2, 5], [-39, 1, 6], [-32, -4, 9], [-27, -2, 8], [-15, -4, 12], [-4, -2, 11],
  [11, -4, 13], [25, -4, 9], [32, -2, 7], [40, -5, 5], [52, -6, 3], [61, -4, 1], [75, -5, 0],
]

const shale = [0x3c2332, 0x52293a, 0x683041, 0x793943, 0x984940, 0xad5949]
const earth = [0x523e2f, 0x715039, 0x8e6040, 0x9e7746, 0xb79a54, 0xc0ad67]
const sandstone = [0x835134, 0x9f6439, 0xb87b45, 0xcc9559, 0xd3a566, 0xecc883]

export function glowingRift(seed: number) {
  return mix(seed + 5) % 4 === 1
}

export function reliefArt(material: number, seed: number, step: number, random: () => number, polygon: Polygon) {
  const ash = material === surface.ash, grass = material === surface.meadow
  const stone = ash ? shale : grass ? earth : sandstone

  function band(path: Profile, from: number, to: number, color: number, alpha: number, roughness: number) {
    const edge = (k: number) => path.map(([x, y, d]): Point => [x, y + k * d])
    polygon([...edge(from), ...edge(to).reverse()], color, alpha, roughness, true)
  }

  // Consume the same random samples even when a chip or blade is smaller than the grid.
  function chip(x: number, y: number, r: number) {
    const height = (.45 + random() * .54) * r, edge = x - r * (.12 + random() * .49)
    if (r < step * .6) return
    const a = x - r, b = x + r, h = y - height
    const left: Point = [a + r * .16, h + .24 * height], top: Point = [x + .34 * r, h + .05 * height]
    const right: Point = [b, h + .61 * height], tip: Point = [x + .14 * r, h + .31 * height]
    polygon([[a, y], [x, y - r * .31], [b + r * .8, y + .19 * r], [b, y + r * .53], [x, y + r * .51]], stone[0], .48, .21)
    polygon([[a, y], left, [edge, h], top, right, [b, y], [x + .58 * r, y + .26 * r], [x - .29 * r, y + .3 * r]], stone[1], 1, .14)
    polygon([[a, y], left, [edge, h], top, [x + .18 * r, h + .38 * height], [edge, y + .12 * r]], stone[3], .88, .12)
    polygon([left, [edge, h], top, tip, [edge, h + .41 * height]], stone[5], .94, .09)
    polygon([tip, right, [b, y], [x + .53 * r, y + .22 * r]], stone[0], .61, .14)
  }

  function tuft(x: number, y: number, r: number) {
    const blades = 3 + Math.floor(random() * 5)
    if (r >= step * .6) polygon([[x - r, y], [x, y - .35 * r], [x + r, y], [x + .35 * r, y + .29 * r],
      [x - r * .72, y + .19 * r]], grass ? 0x4c7427 : 0x9c6a37, .55, .18)
    for (let j = 0; j < blades; j++) {
      const lean = j / (blades - 1) - .5
      const h = r * (.85 + random() * .7 - .93 * Math.abs(lean))
      if (h < step * .5) continue
      const base = x + lean * r, tip: Point = [base + (lean + .1) * r, y - h]
      polygon([[base - .13 * r, y], [base + .14 * r, y + .1 * r], tip], grass ? 0x50702f : 0x926035, .99, .1)
      polygon([[base - .13 * r, y - .25 * h], [base + .05 * r, y - .33 * h], tip],
        grass ? (j % 3 === 0 ? 0xd9e96c : 0x97be3c) : 0xe6b454, 1, .05)
    }
  }

  if (ash) {
    const glow = glowingRift(seed)
    const path = rifts[seed % rifts.length]
    function split(line: Profile) {
      band(line, -1.35, 1.24, 0x522636, .37, 1.8)
      band(line, -.94, .9, 0x4d2735, .8, .82)
      band(line, -.73, .54, 0x291e2b, 1, .54)
      band(line, -.89, -.47, 0x6b3440, .92, .62)
      band(line, .49, .79, 0xb05a47, .9, .42)
      if (glow) band(line, .18, .43, 0x8c2930, 1, .38)
    }
    const [ax, ay] = path[4], [bx, by] = path[path.length - 5]
    split([[ax - 29, ay - 12, 0], [ax - 13, ay - 10, .8], [ax - 9, ay - 5, 1.3], [ax, ay, 2.2]])
    if (seed % 4) split([[bx - 2, by, 2.2], [bx + 7, by + 6, 1.6], [bx + 17, by + 7, .8],
      [bx + 24, by + 12, .8], [bx + 41, by + 14, 0]])
    split(path)
    for (let i = 1; i < path.length - 2; i++) {
      const [x, y, d] = path[i], [u, v, e] = path[i + 1]
      const a = y - .7 * d, b = v - .7 * e
      polygon([[x, a], [u, b], [u - 1, b + e * (.15 + .34 * random())], [x + 1, a + d * .29]],
        i % 2 ? 0x512638 : 0x462335, 1, .42, true)
      if (i % 3 !== 0) polygon([[x, a - .6], [u, b - .6], [u - 3, b + .4], [x + 2, a + .25]], 0xa4544c, .78, .4)
      if (d < 2 || e < 1.6) continue
      const lit = d > 4.5 || random() > .66
      if (lit && glow) {
        polygon([[x, y + .2 * d], [x + .3 * (u - x), y + .04 * d], [u, v + .14 * e],
          [u, v + .46 * e], [x, y + .46 * d]], 0xe84424, 1, .38)
        polygon([[x, y + .33 * d], [u - 1, v + .22 * e], [u, v + .4 * e], [x, y + .46 * d]], 0xff852e, 1, .22)
        if (d > 5.5) polygon([[x + 2, y + .42 * d], [u - 1, v + .25 * e], [u - 2, v + .42 * e]], 0xffdc74, 1, .12)
        if (i % 2 === 0) polygon([[x - .4, y + .34 * d], [x + 2.7, y + .14 * d], [x + 5, y + .51 * d],
          [x - 1, y + .69 * d]], 0x461e2b, .97, .45)
      }
      if (i % 3 === 1) polygon([[x, y + .44 * d], [u, v + .43 * e], [u + 2, v + e], [u - 2, v + .7 * e],
        [x - 3, y + d]], 0x77333a, .96, .4, true)
    }
    for (let i = 0; i < 66; i++) {
      const [a, b, d] = path[1 + Math.floor(random() * (path.length - 2))]
      const x = a + (random() - .5) * 8, y = b + (random() > .46 ? 1 : -1) * (d * .85 + random() ** 2 * 9)
      chip(x, y, .26 + random() ** 4 * 2.8)
    }
    return
  }

  const path = grass ? turf : wash
  band(path, -1.85, 1.43, grass ? 0x85923a : 0xb47c48, .41, 3.2)
  band(path, -1.41, .84, grass ? 0xb3c954 : 0xd7a966, .67, 2.5)
  band(path, -.84, .5, stone[1], .85, 1.46)
  for (let i = 1; i < path.length - 1; i++) {
    const [x, y, d] = path[i], [u, v, e] = path[i + 1]
    const a = y - .76 * d, b = v - .76 * e
    polygon([[x, a], [u, b], [u + 2, v + .39 * e], [x, y + .46 * d]], stone[i % 3 === 0 ? 1 : 2], .88, .84, true)
    polygon([[x, a], [x + (u - x) * .57, a + (b - a) * .53], [u - 1, v + .32 * e], [x + 1, y + .38 * d]],
      stone[i % 3 === 1 ? 3 : 1], .7, .67, true)
    if (!grass) polygon([[x, y - .07 * d], [u, v - .18 * e], [u, v + .01 * e], [x, y + .08 * d]], stone[4], .68, .7)
  }
  band(path, -.97, -.44, grass ? 0x698531 : 0xc38d4f, 1, 1.3)
  band(path, -1.23, -.81, grass ? 0xc7d963 : 0xe6bf7d, .76, 1.6)
  band(path, .06, .52, stone[0], .53, 1.33)
  band(path, .37, .84, grass ? 0x9eb847 : 0xe9bc77, .93, 1.4)
  for (let i = 0; i < 60; i++) {
    const [a, b, d] = path[1 + Math.floor(random() * (path.length - 2))]
    const x = a + (random() - .5) * 14, y = b + d * .48 + random() ** 2 * 7
    if (grass || i % 6 === 0) tuft(x, i % 2 ? y : b - d * .92, .66 + random() ** 2 * 3.34)
    if (!grass || i % 3 === 0) chip(x, y, .44 + random() ** 3 * 3.6)
  }
}
