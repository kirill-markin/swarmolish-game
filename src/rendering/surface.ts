import { mix } from '../generation/campaign-base.ts'
import type { Grain } from './contour.ts'
import { lavaColor } from './inferno.ts'
import type { oceanPainter } from './ocean.ts'

type Ocean = ReturnType<typeof oceanPainter>

// Rendering materials are finer than the passability classes in the simulation.
export const surface = {
  meadow: 1, forest: 2, straw: 3, marsh: 4, snow: 5, desert: 6, loam: 7, ash: 8,
  water: 9, sand: 10, bank: 11, lava: 12, basalt: 13,
} as const

export function surfaceGrid(length: number) {
  return {
    kind: new Uint8Array(length), wet: new Float32Array(length), fire: new Float32Array(length).fill(-30),
    elevation: new Float32Array(length), slope: new Float32Array(length),
  }
}

function blend(a: number, b: number, c: number, d: number, u: number, v: number) {
  const top = a + (b - a) * u
  return top + (c + (d - c) * u - top) * v
}

function shade(color: number, light: number) {
  return Math.min(255, Math.max(0, (color >> 16) + light)) << 16
    | Math.min(255, Math.max(0, (color >> 8 & 255) + light)) << 8
    | Math.min(255, Math.max(0, (color & 255) + light))
}

function waves(x: number, y: number, depth: number, slope: number, z: number, noise: Grain, ocean: Ocean) {
  const swell = noise(x / 5, y * .87) + .42 * noise(x * .54, y * 2.4)
  const crest = depth + swell * .85
  if (crest < .32 && slope < -.1) return 0x79604b
  if (crest < .92 || crest < 2.5 && swell < -.68) return swell > .16 ? 0xb9edce : 0xe2f3cb
  const base = ocean(x, y, z, Math.max(3.2, depth), slope, 1)
  if (swell > 1.01 && depth < 16) return 0xd4f4cf
  const glint = Math.max(34, 96 - Math.max(0, Math.min(-z, depth) - 100) * .22)
  return shade(base, swell > 1.01 ? Math.round(glint) : Math.round(swell * 2) * 6)
}

// Interpolate the signed shores, then shade on the destination grid. Never blend
// across materials or move a shoreline when a different tile owns the sample.
export function surfacePainter(source: ImageData, grid: ReturnType<typeof surfaceGrid>, noise: Grain, ocean: Ocean,
  edgeAt: (x: number, py: number, wet: number, fire: number) => { material: number, color: number }) {
  const { kind, wet, fire, slope } = grid
  const { data, width } = source
  const delta = (at: number, material: number, g: number) => kind[at] === material ? data[at * 4 + 1] - g : 0
  return (k: number, x: number, y: number, u: number, v: number) => {
    const south = k + width
    const depth = blend(wet[k], wet[k + 1], wet[south], wet[south + 1], u, v)
    const jitter = noise(x * .67, y * 1.22)
    const tide = depth + .38 * jitter
    if (tide > 0) return waves(x, y, tide, slope[k], grid.elevation[k], noise, ocean)
    const heat = blend(fire[k], fire[k + 1], fire[south], fire[south + 1], u, v) + jitter * .32
    if (heat > 0) {
      const flow = noise(x / 4, y / 2 + jitter * .3)
      return heat < .42 ? 0x953038 : flow > .74 ? 0xffe98a : lavaColor(x, y, heat, 1, noise)
    }
    const hash = mix(Math.imul(x * 4, 73856093) ^ Math.imul(y * 4, 19349663))
    const grain = (hash & 63) === 0 ? 13 : (hash & 63) === 1 ? -11 : 0
    const near = k + Number(u + jitter * .28 >= .5) + (v - jitter * .23 >= .5 ? width : 0)
    // Only cells spanning two materials need the full terrain rules at subpixel positions.
    const mixed = kind[k] !== kind[k + 1] || kind[k] !== kind[south] || kind[k] !== kind[south + 1]
    const edge = mixed ? edgeAt(x, y, tide, heat) : undefined
    const material = edge?.material ?? kind[k]
    if (material === surface.water || material === surface.sand || material === surface.bank) {
      const ripple = noise(x / 3.2, y / 1.3) + jitter * .48
      const rim = tide + ripple * .61
      const base = rim > -.7 ? 0xa37851 : rim > -1.65 ? 0xc49966
        : material === surface.bank && rim < -3.8 ? (rim > -5.3 ? 0x8c6e51 : 0x645344)
        : rim > -3.1 ? 0xe4c38b : 0xd1b47e
      return shade(base, grain + Math.round(ripple * 2) * 6)
    }
    if (material === surface.basalt || material === surface.lava) {
      const rock = noise(x / 2.5, y / 1.6) + jitter * .4
      return shade(heat > -1.1 ? 0x883745 : rock > .31 ? 0x673847 : 0x492c3d, grain + Math.round(rock * 2) * 6)
    }
    const i = near * 4
    const base = edge?.color ?? (data[i] << 16 | data[i + 1] << 8 | data[i + 2])
    const g = base >> 8 & 255
    const light = blend(delta(k, material, g), delta(k + 1, material, g),
      delta(south, material, g), delta(south + 1, material, g), u, v)
    let texture = jitter * 3
    if (material === surface.ash) {
      const plate = noise(x / 5, y / 3) + jitter * .28
      texture = plate < -.36 ? -10 : plate > .49 ? 7 : jitter * 4
    } else if (material === surface.desert || material === surface.straw || material === surface.snow) {
      const drift = noise(x / 11, y / 1.9 + noise(x / 13, y / 6))
      texture = drift > .36 ? 6 : drift < -.4 ? -7 : 0
    } else if (material !== surface.meadow) texture = Math.round(noise(x / 3, y / 2) * 2) * 4
    return shade(base, 4 * Math.round((light + texture) / 4) + (material === surface.meadow ? 0 : grain))
  }
}
