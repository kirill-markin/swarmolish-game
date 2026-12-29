import { materialRecipes, type MaterialRecipe } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import { projection } from '../world.ts'
import { fortTile } from './fort-art.ts'
import { shadowInk } from './lighting.ts'
import { gold, ink, light, type Brush } from './masonry.ts'
import { pixels } from './pixels.ts'
import { atlasWidth, damageY, siteHeight } from './sheet.ts'
import { directions, tile as unitTile } from './troop.ts'
import { vanishTop } from './vanish.ts'

// Twelve columns below the third outpost strip, clear of the vanish frames on its right.
// Each material has four faces, four manned faces and two pairs of gate poses.
const origin = 2 * atlasWidth / 3
const top = Math.floor(vanishTop / siteHeight) * siteHeight
const tile = (i: number) => ({ u: origin + i % 12 * fortTile, v: top + Math.floor(i / 12) * fortTile })
export const cityTile = (material: MaterialRecipe, kind: number, damage: number) =>
  tile(materialRecipes.indexOf(material) * 36 + kind * 3 + damage)
export const gatePanel = (slope: number, damage: number) => tile(108 + (slope + 1) * 3 + damage)
export const gateShadows = [0, 1].map(i => ({
  ...tile(117 + i), width: fortTile, height: fortTile, left: 32, top: 32,
}))

// A span projects to 24 pixels across and 18 world units down.
const ground = (x: number, slope: number) => Math.round(x * slope * .75 * projection)
const iron = '#43526d', steel = '#8fa8bf'
const stone = { humans: ['#765767', '#b48a76', '#deb992', '#ffe4ad'], demons: ['#432539', '#795063', '#ad7474', '#efad82'] }
const timber = { humans: ['#663c38', '#a35931', '#d98b48', '#ffd480'], demons: ['#502638', '#8e3630', '#ca5126', '#ffab46'] }

function palisade({ box }: Brush, slope: number, colors: string[]) {
  for (let i = 0; i < 6; i++) {
    const x = slope * (4 * i - 10), base = ground(x, slope) + 2
    const top = base - 23 - i % 2 * 2
    box(x - 2, top + 3, 5, base - top - 1, ink)
    box(x - 1, top + 1, 3, 4, ink)
    box(x, top, 1, 2, ink)
    box(x - 1, top + 4, 3, base - top - 4, colors[1])
    box(x - 1, top + 4, 1, base - top - 5, colors[2])
    box(x, top + 2, 1, 4, colors[3])
    box(x - 1, top + 4, 3, 2, colors[2])
    box(x + 1, base - 7, 1, 6, colors[0])
  }
  for (let x = -12; x <= 12; x++) {
    for (const offset of [-13, -3]) {
      const y = ground(x, slope) + offset
      box(x, y, 1, 4, ink)
      box(x, y, 1, 2, Math.abs(x) % 4 === 2 ? colors[0] : colors[1])
      box(x, y, 1, 1, colors[2])
    }
  }
}

function parapet({ box }: Brush, slope: number, rear: boolean, material: MaterialRecipe, colors: string[]) {
  const armored = material === 'stone'
  // The outer merlons switch banks. Leave the inner walk visible behind them.
  for (let x = -15; x <= 15; x++) {
    const y = ground(x, slope), edge = Math.max(0, Math.abs(x) - 9)
    const front = y + 4 - (x * slope > 0 ? edge : 0)
    const back = y - 4 + (x * slope < 0 ? edge : 0)
    box(x, back - 17, 1, front - back + 18, ink)
    if (Math.abs(x) === 15) continue
    box(x, back - 16, 1, front - back, colors[2])
    box(x, back - 16, 1, 1, colors[3])
    for (let j = 0; j < 3; j++) {
      const row = front - 15 + j * 5
      box(x, row, 1, 5, colors[0])
      if ((x + 16 + j * 4) % 8) {
        box(x, row, 1, 4, colors[x * slope > 9 || slope > 0 ? 1 : 2])
        box(x, row, 1, 1, colors[x * slope > 9 || slope > 0 ? 2 : 3])
      }
    }
    if (armored && Math.abs(x) <= 11) {
      for (const band of [front - 15, front - 4]) {
        box(x, band, 1, 3, ink)
        box(x, band, 1, 2, iron)
        box(x, band, 1, 1, steel)
      }
      if (Math.abs(Math.abs(x) - 7) <= 2) {
        box(x, front - 15, 1, 14, ink)
        if (Math.abs(Math.abs(x) - 7) <= 1) box(x, front - 15, 1, 13, Math.abs(x) === 8 ? steel : iron)
        if (Math.abs(x) === 7) for (const dy of [13, 4]) box(x, front - dy, 1, 1, light)
      }
    }
  }
  for (const step of [-8, 0, 8]) {
    const cx = slope * (step + (rear ? 2 : -2))
    for (let dx = -3; dx <= 3; dx++) {
      const x = cx + dx, y = ground(x, slope) - (rear ? 19 : 14)
      const top = y - 6 + (Math.abs(dx) === 3 ? 1 : 0)
      box(x, top, 1, y - top + 1, ink)
      if (Math.abs(dx) === 3) continue
      box(x, top + 1, 1, 5, colors[dx > 0 ? 1 : 2])
      box(x, top + 1, 1, 2, armored ? steel : colors[3])
      if (armored) box(x, top + 3, 1, 1, iron)
    }
  }
}

function tower({ box, oval }: Brush, x: number, y: number, r: number, material: MaterialRecipe, race: Race) {
  const colors = material === 'wood' ? timber[race] : stone[race]
  const top = y - (r > 5 ? 29 : 23)
  for (let dx = -r; dx <= r; dx++) {
    const a = Math.abs(dx), curve = Math.round(Math.sqrt(r * r - a * a) / 2)
    box(x + dx, top, 1, y - top + curve + 1, ink)
    if (a === r) continue
    const band = dx < -r / 2 ? 3 : dx < 0 ? 2 : dx < r / 2 ? 1 : 0
    box(x + dx, top, 1, y - top + curve, colors[band])
    for (const j of [top + 6, y - 5]) {
      box(x + dx, j + curve, 1, 3, material === 'stone' ? iron : colors[0])
      box(x + dx, j + curve, 1, 1, material === 'stone' ? steel : colors[Math.min(3, band + 1)])
    }
  }
  oval(x, top, r + 1, 4, ink)
  oval(x, top, r, 3, colors[3])
  oval(x, top, r - 2, 2, colors[0])
  const cloth = race === 'humans' ? '#2376ad' : '#dc3326'
  box(x - 1, top - 10, 2, 11, ink)
  box(x, top - 10, 1, 10, gold)
  for (let dx = 1; dx <= 7; dx++) {
    const edge = top - 10 + Math.floor(dx / 4)
    box(x + dx, edge, 1, 6 - dx % 4, ink)
    box(x + dx, edge + 1, 1, 4 - dx % 4, cloth)
  }
  box(x - 2, top + 5, 5, 7, ink)
  box(x - 1, top + 6, 2, 4, race === 'humans' ? gold : '#ff5522')
  if (r > 5) {
    for (const dx of [-5, 0, 5]) {
      box(x + dx - 2, top - 4, 5, 6, ink)
      box(x + dx - 1, top - 3, 3, 4, colors[2])
      box(x + dx - 1, top - 3, 3, 1, colors[3])
    }
    box(x - 3, y - 12, 7, 8, ink)
    box(x - 2, y - 11, 5, 6, cloth)
    box(x, y - 10, 1, 4, gold)
  }
}

function panel({ box }: Brush, slope: number, race: Race) {
  const half = slope ? 12 : 18
  for (let x = -half; x <= half; x++) {
    const y = ground(x, slope) + 1
    const top = y - 21 + Math.floor(Math.abs(x) / 5)
    box(x, top, 1, y - top + 1, ink)
    if (!x || Math.abs(x) === half) continue
    const wood = timber[race]
    box(x, top + 1, 1, y - top - 2, wood[Math.abs(x) % 4 === 0 ? 0 : x % 4 === 1 ? 2 : 1])
    box(x, top + 1, 1, 1, wood[3])
    for (const dy of [15, 5]) {
      box(x, y - dy, 1, 4, ink)
      box(x, y - dy + 1, 1, 2, iron)
      box(x, y - dy + 1, 1, 1, x % 4 ? steel : light)
    }
  }
  box(-4, -11, 9, 5, ink)
  box(-3, -10, 7, 3, gold)
  box(-3, -10, 7, 1, light)
  box(0, -9, 1, 2, ink)
}

function damage({ ctx, line }: Brush, slope: number, stage: number) {
  ctx.globalCompositeOperation = 'source-atop'
  for (let i = 0; i < stage; i++) {
    const x = i ? -6 : 4, y = ground(x, slope)
    ctx.clearRect(x - 1, -48, 5, 33 + y)
    line(x, y - 16, x + 3, y - 10, ink, 2)
    line(x + 3, y - 10, x - 1, y - 5, ink, 2)
    line(x - 1, y - 5, x + 2, y - 2, ink, 1)
  }
}

export function paintCityArt(brush: Brush, race: Race) {
  const { ctx } = brush
  function stamp({ u, v }: ReturnType<typeof tile>, draw: () => void) {
    if (u + fortTile > atlasWidth - directions * unitTile || v + fortTile > damageY) {
      throw new RangeError(`City frame at ${u}, ${v} exceeds the scenery strip`)
    }
    ctx.save()
    ctx.translate(u + 32, v + 48)
    draw()
    ctx.restore()
  }
  for (let stage = 0; stage < 3; stage++) {
    for (const slope of [-1, 0, 1]) {
      stamp(gatePanel(slope, stage), () => {
        panel(brush, slope, race)
        damage(brush, slope, stage)
      })
    }
    for (const material of materialRecipes) {
      const colors = material === 'wood' ? timber[race] : stone[race]
      for (let kind = 0; kind < 12; kind++) {
        const slope = kind % 2 ? -1 : 1
        stamp(cityTile(material, kind, stage), () => {
          if (kind >= 8) {
            if (kind >= 10) panel(brush, slope, race)
            for (const x of [-14, 14]) tower(brush, x, ground(x, slope), 4, material, race)
          } else {
            if (material === 'wood') palisade(brush, slope, colors)
            else parapet(brush, slope, kind % 4 >= 2, material, colors)
            if (kind >= 4) tower(brush, 0, 0, 7, material, race)
          }
          damage(brush, slope, stage)
          if (kind >= 8) for (let i = 0; i < stage; i++) {
            const x = i ? -14 : 14, y = ground(x, slope)
            ctx.clearRect(x - 1, y - 34, 9, 8)
            brush.line(x - 2, y - 13, x + 1, y - 9, ink, 2)
            brush.line(x + 1, y - 9, x - 1, y - 5, ink, 2)
          }
        })
      }
    }
  }
  for (const [i, shadow] of gateShadows.entries()) {
    const mask = pixels(fortTile, fortTile)
    for (const x of [-14, 14]) {
      const y = ground(x, i ? -1 : 1)
      for (let j = 0; j < 9; j++) {
        mask.oval(32 + x + j, 32 + y + Math.round(j / 2), 5, 3, shadowInk)
      }
    }
    stamp(shadow, () => {
      ctx.globalAlpha = .32
      ctx.drawImage(mask.canvas, -32, -48)
    })
  }
}
