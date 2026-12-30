import type { MaterialRecipe as Material } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import { basalt } from './hellworks.ts'
import { shadowInk } from './lighting.ts'
import { fortProfiles, originalFortProfile } from '../fort.ts'
import { projection } from '../world.ts'
import { gold, ink, light, roundTower, type Brush } from './masonry.ts'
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

function straightWall({ box, line }: Brush, vertical: boolean, damage: number, material: Material, race: Race) {
  const ash = race === 'demons'
  const base = vertical ? sideBase : wallBase
  if (material === 'wood') {
    const wood = ash ? '#8e3630' : '#a35931', edge = ash ? '#ca5126' : '#d98b48'
    for (let i = 0; i < (vertical ? 7 : 9); i++) {
      const x = vertical ? -3 : i * 4 - 16, y = vertical ? i * 4 - 12 : 2
      const top = y - 23 - i % 2 * 2
      box(x - 2, top + 3, 5, y - top - 1, ink)
      box(x - 1, top + 1, 3, 4, ink)
      box(x, top, 1, 3, gold)
      box(x - 1, top + 4, 3, y - top - 4, wood)
      box(x - 1, top + 4, 1, y - top - 5, edge)
      if (vertical) {
        box(x + 2, top + 4, 5, 5, ink)
        box(x + 2, top + 5, 4, 3, edge)
        box(x + 3, top + 6, 3, 2, wood)
      }
    }
    for (const dy of [-13, -3]) {
      const x = vertical ? 0 : -18, y = dy + (vertical ? -base : 2)
      box(x, y, vertical ? 3 : span, vertical ? base * 2 : 4, ink)
      box(x, y + 1, vertical ? 1 : span, vertical ? base * 2 - 2 : 1, edge)
    }
  } else {
    const colors = ash ? ['#432539', '#795063', '#ad7474', '#efad82'] : ['#765767', '#b48a76', '#deb992', '#ffe4ad']
    const w = vertical ? 14 : span, left = -w / 2
    const armored = material === 'stone'
    box(left - 1, -base - 17, w + 2, 2 * base + 18, ink)
    box(left, -base - 16, w, 2 * base, colors[2])
    for (let row = 0; row < 3; row++) {
      const y = base - 15 + row * 5
      box(left, y, w, 4, colors[1])
      box(left, y, w, 1, colors[2])
      for (let i = row % 2 * 4; i < w; i += 8) box(left + i, y, 1, 4, colors[0])
    }
    if (armored) for (const y of [base - 15, base - 4]) {
      box(left, y, w, 3, ink)
      box(left, y, w, 2, '#43526d')
      box(left, y, w, 1, '#8fa8bf')
    }
    for (let i = 0; i < (vertical ? 3 : 4); i++) {
      const x = left + (vertical ? 0 : i * 9), y = -base - 22 + (vertical ? i * 9 : 0)
      box(x, y, 7, 8, ink)
      box(x + 1, y + 1, 5, 6, colors[1])
      box(x + 1, y + 1, 5, 2, armored ? '#8fa8bf' : colors[3])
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
      if (frame < 3) straightWall(brush, vertical, frame, material, race)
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
    basalt(ctx, variant.u + 3 * wallTile, variant.wall, wallTile * (rubble - 2), 2 * wallTile, material)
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
