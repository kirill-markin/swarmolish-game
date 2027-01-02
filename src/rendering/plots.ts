import type { Tuft } from './ambient-patches.ts'
import type { Race } from '../content/races.ts'
import { mix } from '../generation/campaign-base.ts'
import type { Plot } from '../terrain.ts'
import { projection, type View } from '../world.ts'
import { ashContactInk, contactInk } from './contact.ts'
import { shadowInk } from './lighting.ts'
import type { pixels, random } from './pixels.ts'

type Brush = ReturnType<typeof pixels>

function bed({ box }: Brush, x: number, y: number, half: number, ash: boolean, scale: number, seed: number) {
  const edge = half * scale
  const shadow = ash ? ashContactInk : contactInk
  const fringe = shadowInk + '48'
  // The bank covers the far half of the diamond except for the two side tips.
  for (let row = -scale; row <= edge + scale; row++) {
    const foot = y + 3 * scale - 1 + row
    const outer = Math.max(1, 2 * (edge + scale - Math.abs(row)))
    const inner = Math.max(0, outer - scale)
    box(x - outer, foot, outer - inner, 1, fringe)
    if (inner) box(x - inner, foot, 2 * inner, 1, shadow)
    box(x + inner, foot, outer - inner, 1, fringe)
  }
  for (let row = -edge; row <= edge; row++) {
    const w = Math.max(1, 2 * (edge - Math.abs(row)))
    box(x - w, y + row + scale, 2 * w, 2 * scale, ash ? '#502f3b' : '#69412f')
    box(x - w, y + row, 2 * w, 1, ash ? '#784347' : '#995f36')
    if (scale === 1) continue
    const fleck = mix(seed ^ row * 4 / scale)
    if (w > 2 * scale) {
      const u = x - w + scale + fleck % (2 * (w - scale))
      box(u, y + row, scale, 1, ash ? '#673a40' : '#864e31')
      box(u, y + row - 1, scale / 2, 1, ash ? '#9c5347' : '#bc7940')
    }
    box(x - w, y + row, 2, 1, ash ? '#9c5347' : '#bd7d47')
    if (row > 0) {
      box(x + w - 2, y + row, 2, 1, ash ? '#62303e' : '#7b472d')
      box(x - w, y + row + 1, 2, scale, ash ? '#673a40' : '#835030')
      if (fleck & 1) box(x - w, y + row + scale, 2, scale / 2, ash ? '#502f3b' : '#69412f')
    }
  }
}

function furrow({ box }: Brush, a: number, b: number, side: number, half: number, ash: boolean, scale: number, seed: number) {
  for (let k = 0; k < half * scale; k++) {
    const x = a + side * 2 * k - (side < 0 ? 2 : 0)
    box(x, b - k - scale / 2, 2, scale, ash ? '#492f3b' : '#623d32')
    box(x, b - k + scale / 2, 2, 1, ash ? '#965041' : '#bc7940')
    if (mix(seed ^ k * 4 / scale) % 4 === 0) {
      box(x, b - k + scale, 2, 1, ash ? '#61303b' : '#84472f')
      box(x, b - k + scale - 1, 1, 1, ash ? '#ad5a44' : '#cd8d50')
    }
  }
}

function crop({ box }: Brush, x: number, y: number, scale: number, ash: boolean, ripe: boolean,
  bright: boolean, variant: number, tufts?: Tuft[]) {
  const lean = variant % 3 - 1
  const reach = ash ? scale : (variant % 2 ? 3 : 3.5) * scale
  const shade = ash ? '#432b3a' : '#543c28'
  for (let j = 0; j < reach; j++) {
    const dx = Math.round(j * .4) + (ash ? 0 : Math.round(lean * j / 4))
    const width = ash ? 2 * scale : j < reach - scale * 1.5 ? scale / 2 : scale
    box(x + dx - (ash ? scale : 0), y + Math.round(j * .2), width, 1, shade)
  }
  if (ash) {
    const top = y - scale - (variant % 2) * scale / 2
    box(x - scale, y - scale, 2 * scale, scale, '#6d3338')
    box(x - scale / 2, top, scale, y - top, bright ? '#fb7734' : '#bd4830')
    box(x - scale / 2, top, scale / 2, scale / 2, bright ? '#ffda67' : '#ed7736')
    box(x + lean, y - scale / 2, scale, scale / 2, '#992e2c')
    box(x - scale, y - scale, scale / 2, 1, '#a35b51')
    return
  }
  const ear = scale === 4 && tufts && variant % 5 === 0 ? new Int8Array(reach * 2) : undefined
  const stem = ripe ? '#c48a39' : '#7b993a'
  const light = ripe ? '#ffe792' : '#cee876'
  const head = ripe ? bright ? '#ffda64' : '#eeb33e' : '#b5c848'
  for (let j = 0; j < reach; j++) {
    const u = x + Math.round(lean * j / 4)
    const tip = reach - j
    if (tip > 2 * scale) {
      box(u, y - j, scale / 2, 1, stem)
      if (j < scale) {
        box(u - j, y - j - scale / 2, scale / 2, 1, ripe ? '#dfa542' : '#9eb244')
        box(u + j, y - j, scale / 2, 1, stem)
      }
    } else {
      // Stagger the kernels on either side of the stalk and taper the ear.
      const width = Math.min(tip, scale / 2, 2 * scale - tip + 1) * 2 + scale / 2
      const left = u - Math.floor(width / 2) + (Math.floor(tip / (scale / 2)) & 1)
      if (ear) {
        ear[j * 2] = left - x
        ear[j * 2 + 1] = left - x + width
      }
      box(left, y - j, width, 1, stem)
      box(left, y - j, width - 1, 1, head)
      box(left, y - j, scale / 2, 1, light)
    }
  }
  if (ear) tufts!.push({ x, y, radius: 9, height: reach, hash: variant, ear })
}

export function paintPlots(
  brush: Brush, { cx, cy }: View, plots: readonly Plot[], race: Race, roll: ReturnType<typeof random>, density?: number, tufts?: Tuft[],
): void {
  const { box, line, canvas } = brush
  const ash = race === 'demons'
  const scale = density ?? 1
  for (const plot of plots) {
    const x = Math.round(cx + plot.x), y = Math.round(cy + plot.y * projection)
    // Keep both the raised bank and the grain heads within the reserved footprint.
    const half = Math.floor(Math.min(plot.width / 4, (plot.height * projection - 4) / 2))
    const side = roll(2) ? 1 : -1
    const ripe = roll(3) !== 0
    const visible = x + 2 * half + 2 >= 0 && y + half + 5 >= 0
      && (x - 2 * half - 2) * scale < canvas.width && (y - half - 4) * scale < canvas.height
    const seed = plot.x ^ plot.y << 8
    if (visible) bed(brush, x * scale, (y + 1) * scale, half, ash, scale, seed)
    for (let i = 3; i < 2 * half; i += 5) {
      const a = x + side * (i - 2 * half), b = y + 1 + Math.floor(i / 2)
      if (visible) {
        if (scale === 1) line(a, b, a + side * 2 * half, b - half, ash ? '#492f3b' : '#623d32', 2)
        else furrow(brush, a * scale, (y + 1 + i / 2) * scale, side, half, ash, scale, seed ^ i << 16)
      }
      for (let j = 2; j < 2 * half - 1; j += 3 + roll(2)) {
        // Crops in later plots must keep their seed even when the tile clips this one.
        const bright = (ash || ripe) && roll(3) === 0
        if (!visible) continue
        const px = a + side * j, py = b - Math.floor(j / 2)
        if (scale > 1) {
          const variant = mix(seed ^ i << 16 ^ j << 24)
          const base = (y + 1 + (i - j) / 2) * scale
          crop(brush, px * scale, base, scale, ash, ripe, bright, variant, tufts)
        } else if (ash) {
          box(px, py, 2, 1, '#432b3a')
          box(px - 1, py - 1, 2, 1, bright ? '#ffae45' : '#c75736')
        } else {
          line(px, py, px + 1, py - 2, ripe ? '#c48a39' : '#7b993a', 1)
          box(px, py - 3, 2, 2, ripe ? bright ? '#ffe792' : '#f6c653' : '#cdd95c')
        }
      }
    }
  }
}
