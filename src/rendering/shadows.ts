import { projection } from '../world-core.ts'
import type { SiteRecipe } from '../content/building-art.ts'
import { fortProfiles, originalFortProfile } from '../fort.ts'
import { arrowSize, arrowY } from './archer.ts'
import { deathFrames } from './effects.ts'
import { pixels, scaledBrushes } from './pixels.ts'
import { gateY, sideBase, wallBase } from './rampart.ts'
import { hallShade } from './sheet.ts'
import { castleY, directions } from './troop.ts'
import { squash } from './vanish.ts'
import { castX, castY, shadowInk } from './lighting.ts'

const { span } = fortProfiles[originalFortProfile]

function tile(u: number, v: number, width: number, height: number, left: number, top: number) {
  return { u, v, width, height, left, top }
}

export type Shadow = ReturnType<typeof tile>
const row = castleY + 30
export const shade = {
  keep: tile(144, row, 160, 76, 68, 30),
  tower: tile(304, row, 76, 48, 24, 16),
  shell: tile(464, row, 14, 8, 7, 4),
  wall: tile(104, gateY, 50, 20, 19, 6),
  side: tile(154, gateY, 30, 36, 9, 15),
  gate: tile(184, gateY, 74, 22, 32, 6),
  outpost: tile(258, gateY, 68, 34, 26, 12),
  hall: hallShade,
  vanish: squash.map((_, i) => tile(104 + i * 20, gateY + 36, 20, 12, 6, 3)),
  arrows: Array.from({ length: directions }, (_, i) => tile((directions + i) * arrowSize, arrowY, arrowSize, arrowSize, 8, 8)),
  fallenGuard: Array.from({ length: deathFrames }, (_, i) => tile(240 + i * 44, castleY + 110, 44, 18, 21, 7)),
  fallenTroop: Array.from({ length: deathFrames }, (_, i) => tile(240 + i * 20, castleY + 128, 20, 10, 10, 3)),
}

export function siteShadow(recipe: SiteRecipe | 'keep', radius: number): Shadow {
  return recipe === 'keep' ? shade.keep : radius >= 30 ? shade.hall : radius >= 25 ? shade.outpost : shade.tower
}

export function paintShadows({ ctx, scale }: ReturnType<typeof pixels>) {
  // Union opaque shapes before applying opacity so the projected volumes meet without seams.
  const mask = pixels(shade.keep.width * scale, shade.keep.height * scale)
  mask.ctx.scale(scale, scale)
  const brush = { ...mask, ...scaledBrushes(mask.ctx, scale) }
  const dx = (h: number) => castX(h * scale) / scale
  const dy = (h: number) => castY(h * scale) / scale
  function stamp(shape: Shadow, opacity: number, paint: (brush: ReturnType<typeof pixels>) => void) {
    mask.ctx.clearRect(0, 0, shape.width, shape.height)
    mask.ctx.save()
    mask.ctx.translate(shape.left, shape.top)
    paint(brush)
    mask.ctx.restore()
    ctx.save()
    ctx.globalAlpha = opacity
    ctx.drawImage(mask.canvas, 0, 0, shape.width * scale, shape.height * scale, shape.u, shape.v, shape.width, shape.height)
    ctx.restore()
  }

  function column(brush: ReturnType<typeof pixels>, x: number, y: number, radius: number, height: number) {
    for (let h = 0; h <= height; h += 2 / scale) {
      brush.oval(x + dx(h), y + dy(h), radius, Math.round(radius * projection), shadowInk)
    }
  }

  stamp(shade.keep, .35, brush => {
    column(brush, 0, 0, 48, 50)
    for (const [x, y, r] of [[-48, 5, 17], [28, 17, 17], [48, -17, 14]]) {
      column(brush, x, y, r, 46)
      for (let h = 46; h <= 76; h += 2 / scale) {
        const size = Math.round(scale * r * (78 - h) / 30) / scale
        brush.oval(x + dx(h), y + dy(h), size, Math.round(scale * size * projection) / scale, shadowInk)
      }
    }
  })
  stamp(shade.keep, .29, ({ oval }) => {
    oval(0, 1, 53, 27, shadowInk)
    oval(-47, 6, 19, 10, shadowInk)
    oval(29, 18, 19, 10, shadowInk)
    oval(49, -16, 16, 8, shadowInk)
  })
  stamp(shade.tower, .35, brush => {
    column(brush, 0, 0, 20, 42)
    brush.oval(castX(42), castY(42), 25, 13, shadowInk)
    column(brush, 0, 0, 16, 60)
  })
  stamp(shade.tower, .29, ({ oval }) => oval(1, 1, 23, 12, shadowInk))
  for (const shape of [shade.outpost, shade.hall]) {
    const radius = shape === shade.hall ? 42 : 27
    function footprint(brush: ReturnType<typeof pixels>, x: number, y: number) {
      for (let j = -Math.floor(radius * projection); j <= radius * projection; j += 1 / scale) {
        const half = radius - Math.abs(j) / projection
        brush.box(x - half, y + j, half * 2 + 1 / scale, 1 / scale, shadowInk)
      }
    }
    stamp(shape, .35, brush => {
      for (let h = 0; h <= radius; h += 2 / scale) footprint(brush, dx(h), dy(h))
    })
    stamp(shape, .29, brush => footprint(brush, 0, 0))
  }
  for (const shape of [shade.wall, shade.side]) {
    const width = shape === shade.side ? 14 : span
    const base = shape === shade.side ? sideBase : wallBase
    stamp(shape, .35, ({ box }) => {
      for (let h = 0; h <= 17; h += 1 / scale) box(dx(h) - width / 2, dy(h) - base, width, 2 * base + 1, shadowInk)
      if (shape === shade.wall) {
        for (const x of [-17, -5, 7]) box(x + castX(23), base + castY(23) - 1, 8, 2, shadowInk)
      } else {
        for (const y of [-base, 0]) box(5 + castX(23), y + castY(23), 2, 8, shadowInk)
      }
    })
    stamp(shape, .25, ({ box }) => box(1 - width / 2, 1 - base, width + 2, 2 * base + 2, shadowInk))
  }
  stamp(shade.gate, .35, brush => {
    for (const side of [-1, 1]) column(brush, side * (span / 2 + 5), 0, 7, 25)
  })
  for (const [i, [width, height, lift]] of squash.entries()) {
    stamp(shade.vanish[i], .4 * height / 32, brush => {
      column(brush, castX(lift), castY(lift), Math.round(5 * width / 32), Math.round(14 * height / 32))
    })
  }
  stamp(shade.shell, .32, ({ oval }) => oval(0, 0, 6, 3, shadowInk))
  for (const [i, arrow] of shade.arrows.entries()) {
    const angle = 2 * Math.PI * i / shade.arrows.length
    const x = 5 * Math.cos(angle), y = 5 * Math.sin(angle)
    stamp(arrow, .28, ({ line }) => line(-x, -y, x, y, shadowInk, 2))
  }
  for (let i = 0; i < deathFrames; i++) {
    const opacity = .4 * Math.min(1, (deathFrames - i) / 3)
    stamp(shade.fallenGuard[i], opacity, ({ oval }) => oval(2, 1, 20, 7, shadowInk))
    stamp(shade.fallenTroop[i], opacity, ({ oval }) => oval(1, 1, 8, 3, shadowInk))
  }
}
