import type { MaterialRecipe as Material } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import { basalt } from './hellworks.ts'
import { shadowInk } from './lighting.ts'
import { fortProfiles, originalFortProfile } from '../fort.ts'
import { projection } from '../world.ts'
import { lookout } from './architecture.ts'
import { battlement, gold, ink, light, roundTower, stonework, type Brush } from './masonry.ts'
import { random } from './pixels.ts'
import { ring } from './effects.ts'

const { span } = fortProfiles[originalFortProfile]

const stone = ['#d3b99a', '#ad9185', '#edd2a6', '#c4aa92']
export const wallTile = 64
export const wallY = ring.v + ring.rows * ring.height
export const gateY = wallY + 2 * wallTile
export const rubble = 7
export const wallBase = 4
export const wallSlope = .75 * projection
export const sideBase = Math.round(span * projection) / 2
export const gateHeight = 40 + wallBase

function masonry(brush: Brush, vertical: boolean, damage: number, material: Material) {
  const { box, line } = brush
  const w = vertical ? 14 : span
  const base = vertical ? sideBase : wallBase
  const left = -w / 2, depth = 2 * base
  box(left - 1, -base - 17, w + 2, depth + 18, ink)
  box(left, -base - 16, w, depth, material === 'wood' ? '#87604b' : material === 'brick' ? '#985349' : '#9d7d79')
  box(left, -base - 16, w - 3, depth, material === 'wood' ? '#b88455' : material === 'brick' ? '#c87957' : '#d7aa82')
  box(left, -base - 16, 2, depth, light)
  stonework(brush, left, base - 15, w, 15, () => 0, i => i >= w - 3 ? 2 : 1, material)
  box(left, base - 17, w, 3, '#735164')
  box(left, base - 17, w - 2, 2, light)
  box(left, base - 2, w, 2, '#614959')
  lookout(brush, vertical ? 1 : -1, vertical ? -sideBase / 2 - 19 : -base - 19, vertical ? 1 : -1)
  const count = vertical ? 2 : 3
  for (let i = 0; i < count; i++) {
    const x = vertical ? -6 : left + 1 + i * 12
    const y = vertical ? -base + i * sideBase - 21 : -base - 22
    const width = vertical ? 7 : 8
    box(x + 2, y + 6, width + 1, 8, '#37244177')
    if (material === 'wood') {
      for (let j = 0; j < width; j += 3) {
        const top = y + (j % 2 ? 2 : 0)
        line(x + j, top + 2, x + j, top + 11, ink, 3)
        line(x + j + 1, top, x + j + 1, top + 9, '#c59962', 1)
      }
    } else {
      battlement(brush, x, y, width, 5, 6)
      if (material === 'brick') box(x + 1, y + 6, width - 2, 4, '#a95850')
    }
  }
  for (let i = 0; i < damage; i++) {
    const x = (i ? 1 : -1) * (vertical ? 2 : 8)
    const y = vertical ? -22 + i * 10 : -16
    line(x, y, x + 3, y + 5, ink, 2)
    line(x + 3, y + 5, x - 2, y + 9, ink, 2)
    line(x - 2, y + 9, x, y + 13, ink, 2)
  }
}

function crumble({ box, oval, ctx }: Brush, vertical: boolean, frame: number, material: Material) {
  const rand = random(133)
  const t = (frame - 2) / (rubble - 2)
  oval(2, 1, vertical ? 8 : 19, vertical ? 13 : 6, shadowInk + '66')
  for (let i = 0; i < 23; i++) {
    const x = (rand(31) - 15) * (vertical ? 0.4 : 1)
    const y = (rand(21) - 10) * (vertical ? 1 : 0.4)
    const lift = (i % 3 ? 0 : 14 + rand(12)) * 4 * t * (1 - t)
    box(x - 2, y - lift - 2, 6, 5, '#503e49')
    const shade = rand(4)
    box(x - 1, y - lift - 1, material === 'wood' ? 5 : 4, material === 'wood' ? 2 : 3,
      material === 'wood' ? ['#a5704d', '#a88159', '#d2a872', '#87543d'][shade]
        : material === 'brick' ? ['#ae5852', '#d77951', '#df9369', '#935251'][shade] : stone[shade])
    box(x - 1, y - lift - 1, 3, 1, light)
  }
  ctx.globalAlpha = 1 - t
  for (let i = 0; i < 10; i++) {
    const x = (rand(37) - 18) * (0.6 + t)
    const y = 2 - t * (8 + rand(23))
    oval(Math.round(x), Math.round(y), 6, 5, '#be895d')
    oval(Math.round(x), Math.round(y) - 3, 6, 5, '#ffe2a0')
  }
}

const rampartVariants = {
  wood: { u: 520, wall: wallY - 3 * wallTile, gate: gateY - 3 * wallTile },
  brick: { u: 520, wall: wallY, gate: gateY },
  stone: { u: 0, wall: wallY, gate: gateY },
} as const satisfies Record<Material, { u: number, wall: number, gate: number }>

export function rampartFrames(material: Material) {
  return rampartVariants[material]
}

export function paintRamparts(brush: Brush, race: Race, material: Material) {
  const { ctx, box } = brush
  const variant = rampartFrames(material)
  ctx.save()
  ctx.translate(variant.u, variant.wall - wallY)
  for (const vertical of [false, true]) {
    for (let frame = 0; frame <= rubble; frame++) {
      ctx.save()
      ctx.translate(frame * wallTile + 32, wallY + Number(vertical) * wallTile + 40)
      if (frame < 3) masonry(brush, vertical, frame, material)
      else crumble(brush, vertical, frame, material)
      ctx.restore()
    }
  }
  for (const side of [-1, 1]) {
    const x = 32 + side * (span / 2 + 5)
    if (material === 'wood') {
      box(x - 6, gateY + 14, 13, 26, ink)
      box(x - 5, gateY + 15, 11, 24, '#8b5a48')
      for (const dx of [-5, -2, 1, 4]) box(x + dx, gateY + 16 + Math.round(dx / 5), 1, 21, '#d6a467')
      box(x - 5, gateY + 22, 11, 2, '#c19368')
      box(x - 5, gateY + 35, 11, 2, '#67464b')
    } else {
      roundTower(brush, x, gateY + 14, 5, 25, material)
    }
    box(x - 2, gateY + 24, 4, 9, ink)
    box(x - 1, gateY + 25, 1, 6, '#bd6935')
    brush.oval(x, gateY + 13, 6, 3, light)
    brush.oval(x, gateY + 13, 4, 2, '#ae7856')
    box(x - 1, gateY + 2, 3, 13, ink)
    box(x, gateY + 1, 1, 13, gold)
    brush.oval(x, gateY + 2, 2, 2, gold)
    for (let i = 1; i <= 14; i++) {
      const y = gateY + 4 + Math.round(Math.sin(i / 3))
      box(x - i * side, y, 1, 10 - Math.floor(i / 2), '#8e2239')
      box(x - i * side, y, 1, 8 - Math.floor(i / 2), i < 6 ? '#f14236' : '#c52b36')
      box(x - i * side, y, 1, 1, '#ff8753')
    }
  }
  for (let j = 0; j < 3; j++) {
    for (let i = -7; i <= 7; i++) {
      const y = gateY + 45 + j * 6 + Math.floor(Math.abs(i) / 2)
      box(32 + i, y + 1, 1, 3, '#885634')
      box(32 + i, y, 1, 2, light)
    }
  }
  if (race === 'demons') {
    basalt(ctx, variant.u, variant.wall, wallTile * (rubble + 1), 2 * wallTile, material)
    basalt(ctx, variant.u, variant.gate, wallTile, wallTile, material)
    for (const x of [9, 55]) {
      box(x - 1, gateY + 25, 3, 7, '#ff4825')
      box(x, gateY + 28, 1, 4, light)
    }
  }
  ctx.restore()
  if (material === 'stone') {
    box(72, gateY, 26, 5, ink)
    box(72, gateY + 6, 24, 3, '#ffb52e')
  }
}
