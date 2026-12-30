import { tone, type Grain } from './contour.ts'
import type { Brush } from './masonry.ts'
import type { random } from './pixels.ts'
import { projection } from '../world-core.ts'
import { treeTile } from './landscape-layout.ts'

export const ash = [0x633842, 0x71404a, 0x80464b, 0x8d4e4c, 0x9b594e]
export const basaltRim = [0x352333, 0x4a2d3e, 0x613541, 0x763e44, 0x9b5348, 0xb9684c, 0xdf8859]
export const basaltFace = [0x211c30, 0x322238, 0x442941, 0x563549, 0x693d4f, 0x875065, 0xab6365, 0xe48359, 0xffb35d]
export const cinders = [0x3f2233, 0x602638, 0x8e3039, 0xc54326, 0xff7022]
const magma = [0x811836, 0xb62722, 0xe33116, 0xfa4814, 0xff6d12, 0xff9519, 0xffb825, 0xffdf50, 0xfff5aa]

export function lavaColor(x: number, y: number, d: number, north: number, noise: Grain) {
  const flow = noise(x / 18, y / 9)
  const crust = Math.abs(noise(x / 7 + flow * 2, y / 5))
  if (d < 1.4 && north < 0) return 0x5b2033
  return tone(magma, 5 + flow * 2 - crust * 5 + noise(x, y) * .55 + (d < 3 || crust < .08 ? 2 : 0))
}

export function fissure(x: number, y: number, noise: Grain, ground: number) {
  const heat = noise(x / 68, y / 47)
  if (heat < .18) return ground
  const gap = Math.abs(noise(x / 25, y / 16) + noise(x / 8, y / 5) * .29)
  if (gap < .028 && heat > .42) return heat > .67 ? 0xff9733 : 0xdd4925
  return gap < .075 ? 0x4f2636 : gap < .14 ? 0x74303b : ground
}

export function footing(box: Brush['box'], x: number, y: number, r: number, color: string) {
  const depth = Math.round(r * projection)
  for (let dy = -depth; dy <= depth; dy++) {
    const half = Math.round(r * Math.sqrt(1 - (dy / depth) ** 2))
    box(x - half, y + 1 - depth + dy, 2 * half + 1, 1, color)
  }
}

export function needles({ box }: Brush, x: number, y: number, r: number, roll: ReturnType<typeof random>) {
  footing(box, x, y, r, '#211828')
  for (const s of [0, -1, 1]) {
    const rise = Math.round(r * projection * (s ? .4 : .8))
    const h = Math.min(treeTile.top - rise - 1, Math.round(r * (s ? .85 : 2) + roll(7)))
    const lean = s ? s * .32 : (roll(7) - 3) * .05
    for (let j = 0; j < h; j++) {
      const px = x + s * r * .46 + lean * j
      const half = Math.round((s ? .39 : .7) * r * (1 - (j / h) ** 2))
      const py = y - j - rise
      box(px - half - 1, py - 1, 2 * half + 3, 2, '#1e1728')
      box(px - half, py, half * 2, 1, '#392038')
      box(px - half, py, half, 1, j > h * .75 ? '#9a4246' : '#653044')
      box(px - half, py, 1, 1, j > h * .75 ? '#ff8b38' : '#a43b36')
      if (j < h * .4) box(px + Math.sin(j * .6), py, 1, 1, j < 4 ? '#ffb62e' : '#cf3322')
    }
  }
}
