import type { MaterialRecipe as Material } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import { basalt, hellworks } from './hellworks.ts'
import { shadowInk } from './lighting.ts'
import { lookout } from './architecture.ts'
import { battlement, gold, ink, light, roundTower, stonework, type Brush } from './masonry.ts'
import { pixels, random } from './pixels.ts'
import { breakTop, crack, paintDamage, stones } from './damage.ts'

const pitch = (i: number) => Math.round(i / 6)

function windowAt({ box }: Brush, x: number, y: number) {
  box(x - 4, y, 9, 12, '#915e52')
  box(x - 2, y - 2, 5, 14, ink)
  box(x - 3, y, 7, 11, ink)
  box(x - 1, y + 1, 3, 8, '#eb5426')
  box(x - 1, y + 4, 2, 5, gold)
  box(x - 4, y + 11, 9, 2, '#6d5060')
  box(x - 4, y + 11, 8, 1, light)
}

function spire({ box, oval }: Brush, x: number, y: number, radius: number) {
  for (let tier = 5; tier >= 1; tier--) {
    const r = Math.round(radius * (tier / 5) ** 1.24)
    const base = y - (5 - tier) * 5
    for (let i = -r; i <= r; i++) {
      const t = i / r
      const edge = base + Math.round(0.47 * Math.sqrt(r * r - i * i))
      const rise = Math.round(8 * (1 - Math.abs(t)))
      const face = t < -0.78 ? '#5471bd' : t < -0.29 ? '#78aeeb' : t < 0.18 ? '#476cca' : t < 0.57 ? '#344a97' : '#2d3067'
      box(x + i, edge - rise - 3, 1, rise + 6, ink)
      if (Math.abs(i) === r) box(x + i + Math.sign(i), edge - 3, 1, 6, ink)
      box(x + i, edge - rise - 2, 1, rise + 3, face)
      box(x + i, edge, 1, 1, t < 0 ? '#99dbfc' : '#526dcc')
    }
  }
  oval(x, y - 26, 3, 3, ink)
  oval(x, y - 26, 2, 2, gold)
  box(x - 1, y - 27, 2, 1, light)
}

function hall(brush: Brush, material: Material) {
  const { box, line } = brush
  stonework(brush, 43, 52, 45, 50, pitch, i => i < 10 ? 0 : 1, material)
  stonework(brush, 88, 59, 18, 45, i => -i, i => i < 5 ? 2 : 3, material)
  for (const x of [51, 65, 79]) windowAt(brush, x, 60 + pitch(x - 43))
  for (const x of [94, 102]) windowAt(brush, x, 65 - (x - 88))

  // Roof courses fan out from a short ridge, with the right hip in shadow.
  for (let i = 0; i <= 70; i++) {
    const x = 39 + i, y = 50 + pitch(Math.min(i, 49)) - Math.max(0, i - 49)
    box(x, y, 1, 8, ink)
    box(x, y + 3, 1, 3, i < 49 ? '#edbd80' : '#936671')
    box(x, y + 3, 1, 1, i < 49 ? light : '#c29982')
  }
  for (let row = 0; row <= 27; row++) {
    const t = row / 27
    const left = Math.round(64 - t * 25)
    const corner = Math.round(84 + t * 4)
    const right = Math.round(84 + t * 25)
    for (let x = left; x <= right; x++) {
      const y = 23 + row + pitch(x - left) - Math.round(Math.max(0, x - corner) * 7 / 6)
      const tile = (x + 2 * Math.floor(row / 5) + Math.round(row / 3)) % 7
      const face = x < corner ? tile === 0 ? '#4261a4' : '#537ed1' : '#323978'
      if (x === left) box(x - 1, y - 1, 1, 4, ink)
      if (x === right) box(x + 1, y - 1, 1, 4, ink)
      box(x, y, 1, 2, row % 5 === 2 ? '#242b60' : row % 5 === 3 ? (x < corner ? '#91bff3' : '#4c57a4') : face)
    }
  }
  line(64, 23, 39, 50, '#a2d9ff', 2)
  line(84, 26, 88, 57, '#283567', 2)
  line(64, 23, 84, 26, '#ffb338', 2)
}

function entry({ box, oval, line }: Brush) {
  for (let i = -16; i <= 16; i++) {
    const x = 62 + i, base = 127 + pitch(i)
    for (const [radius, color] of [[16, ink], [14, i < 4 ? light : '#d0a588'], [11, '#644254'], [9, ink]] as const) {
      if (Math.abs(i) > radius) continue
      const rise = 15 + Math.round(Math.sqrt(radius * radius - i * i))
      box(x, base - rise, 1, rise + 1, color)
    }
    if (Math.abs(i) <= 8) {
      const rise = 13 + Math.round(Math.sqrt(64 - i * i))
      box(x, base - rise, 1, rise, i % 4 === 0 ? '#4c2532' : i < 0 ? '#ae512f' : '#84362b')
      if ((i - 1) % 4 === 0) box(x, base - rise + 2, 1, rise - 2, '#ee9141')
    }
    for (let j = 0; j < 3; j++) {
      if (Math.abs(i + j) > 11 + j) continue
      box(x, base + j * 4, 1, 5, ink)
      box(x, base + j * 4, 1, 3, j ? '#d9af8a' : '#aa8276')
      box(x, base + j * 4, 1, 1, light)
    }
  }
  for (const y of [114, 122]) {
    line(53, y - 1, 70, y + 2, ink, 2)
    for (let x = 55; x <= 70; x += 5) box(x, y + pitch(x - 62), 1, 1, gold)
  }
  box(62, 105, 1, 22, ink)
  oval(62, 119, 2, 2, gold)
  oval(62, 119, 1, 1, ink)
  box(58, 93, 9, 8, ink)
  box(59, 94, 7, 6, '#e39942')
  box(59, 94, 6, 4, light)
}

function turret(x: number, y: number, material: Material) {
  const brush = pixels(144, 152)
  const { box } = brush
  roundTower(brush, x, y, 14, 45, material)
  windowAt(brush, x - 4, y + 11)
  box(x + 7, y + 10, 4, 10, ink)
  box(x + 8, y + 11, 1, 7, '#ed7432')
  box(x + 7, y + 20, 4, 1, '#deb18d')
  for (let i = -6; i <= 6; i++) {
    const top = y + 25 + pitch(i)
    box(x + i, top, 1, 20 - Math.abs(i), ink)
    if (Math.abs(i) < 6) box(x + i, top, 1, 18 - Math.abs(i), i < 2 ? '#e73537' : '#952436')
    box(x + i, top, 1, 2, gold)
  }
  for (let i = -3; i <= 3; i++) box(x - 3 + Math.abs(i), y + 33 + i, 7 - Math.abs(i) * 2, 1, gold)
  spire(brush, x, y - 3, 19)
  return brush.canvas
}

function roofFlag({ box, oval }: Brush) {
  box(73, 4, 3, 21, ink)
  box(74, 4, 1, 20, '#edaa52')
  oval(74, 4, 3, 3, ink)
  oval(74, 4, 2, 2, gold)
  box(73, 3, 2, 1, light)
  for (let i = 0; i < 28; i++) {
    const y = Math.round(8 + 1.5 * Math.sin(i / 4))
    const cut = Math.max(0, i - 19)
    box(76 + i, y, 1, 12 - cut, '#741e38')
    box(76 + i, y, 1, 10 - cut, i > 10 && i < 18 ? '#bc243d' : '#f14236')
    box(76 + i, y, 1, 2, '#ff8552')
  }
  box(71, 23, 7, 4, ink)
  box(70, 25, 9, 3, ink)
  box(72, 24, 5, 2, gold)
  box(72, 24, 2, 1, light)
  box(71, 26, 7, 1, '#b57539')
}

function gatehouse(material: Material) {
  const brush = pixels(144, 152)
  const { canvas, box } = brush
  stonework(brush, 100, 98, 23, 35, i => -Math.round(1.42 * i), () => 3, material)
  for (let i = 2; i >= 0; i--) battlement(brush, 97 + i * 6, 87 - i * 8, 9, 5, 6)
  for (const [x, y] of [[40, 56], [120, 68]]) {
    roundTower(brush, x, y, 11, 30, material)
    windowAt(brush, x - 2, y + 10)
    spire(brush, x, y - 2, 15)
  }
  hall(brush, material)
  roofFlag(brush)
  stonework(brush, 24, 86, 77, 35, pitch, i => i < 20 || i > 60 ? 2 : 1, material)
  for (let i = 0; i < 77; i++) {
    const y = 80 + pitch(i)
    box(24 + i, y, 1, 11, ink)
    box(24 + i, y + 1, 1, 5, '#a7847c')
    box(24 + i, y + 6, 1, 3, '#d7ac85')
    box(24 + i, y + 6, 1, 1, light)
  }
  for (const [x, side] of [[46, -1], [68, 1]] as const) lookout(brush, x, 76 + pitch(x - 24), side)
  for (let i = 0; i < 7; i++) battlement(brush, 26 + i * 11, 74 + pitch(i * 11), 7, 4, 6)
  entry(brush)
  return canvas
}

export function paintKeep(ctx: OffscreenCanvasRenderingContext2D, u: number, castleY: number, damageY: number, race: Race, material: Material) {
  const hall = gatehouse(material)
  const center = race === 'demons' ? hellworks('keep', hall, material) : hall
  const left = turret(24, 75, material), right = turret(100, 87, material)
  if (race === 'demons') {
    for (const tower of [left, right]) basalt(tower.getContext('2d')!, 0, 0, tower.width, tower.height, material)
  }
  for (const image of [center, left, right]) ctx.drawImage(image, u, castleY)

  // Layer each stage in the same order as the intact keep. The ruins fall independently.
  const gate = paintDamage(ctx, center, u, damageY, [
    tile => crack(tile, 48, 85, 1),
    tile => {
      tile.ctx.clearRect(70, 0, 34, 23)
      crack(tile, 63, 58, 1)
      stones(tile, 47, 126)
    },
    tile => {
      tile.ctx.clearRect(0, 0, 29, 69)
      tile.ctx.clearRect(129, 0, 15, 80)
      breakTop(tile, 29, [69, 72, 67, 64, 61, 58, 64, 69, 72, 71, 66, 66, 61, 58, 60, 67, 74, 77, 73, 70])
      crack(tile, 76, 96, -1)
      stones(tile, 57, 136)
    },
  ])
  const west = paintDamage(ctx, left, u, damageY, [
    tile => {
      crack(tile, 20, 86, 1)
      stones(tile, 26, 126)
    },
    tile => {
      tile.ctx.clearRect(0, 0, 144, 82)
      breakTop(tile, 9, [82, 87, 91, 91, 85, 82])
    },
    tile => {
      breakTop(tile, 9, [92, 96, 93, 98, 97, 90])
      stones(tile, 18, 121)
    },
  ])
  const east = paintDamage(ctx, right, u, damageY, [
    tile => crack(tile, 104, 98, -1),
    tile => stones(tile, 107, 136),
    tile => {
      tile.ctx.clearRect(0, 0, 144, 94)
      breakTop(tile, 85, [94, 97, 103, 101, 96, 95])
      crack(tile, 95, 106, 1)
    },
  ])
  return [
    { image: gate, delay: 1, drift: 0 },
    { image: west, delay: 0, drift: -1 },
    { image: east, delay: 0.5, drift: 1 },
  ]
}

export const collapseFrames = 9

export function collapse(parts: ReturnType<typeof paintKeep>, frame: number, material: Material, race: Race): OffscreenCanvas {
  const { canvas, ctx, box, oval, line } = pixels(144, 152)
  const rand = random(83)
  const ink = '#392d3e'
  const stone = material === 'wood' ? ['#9f6b49', '#d5a064', '#ac7752', '#8e6050']
    : material === 'brick' ? ['#a3564d', '#cb765a', '#ad584e', '#914849']
      : race === 'demons' ? ['#523b54', '#76556b', '#a47a82', '#61465e'] : ['#89737a', '#b39886', '#d2b798', '#a28b86']
  function brick(x: number, y: number, w: number, h: number) {
    box(x - 1, y - 1, w + 2, h + 2, ink)
    box(x, y, w, material === 'wood' ? Math.min(h, 3) : h, stone[rand(4)])
    box(x, y, w - 1, 1, '#edd2a6')
    box(x + w - 2, y + 1, 2, h - 1, '#685669')
  }

  oval(76, 118, 56, 23, shadowInk + '66')
  oval(72, 116, 48, 18, '#51414a')
  for (let i = 0; i < 80; i++) {
    const x = rand(100) - 50
    const y = 101 + Math.abs(x) / 5 + rand(24)
    brick(72 + x, y, 4 + rand(7), 3 + rand(4))
  }
  for (const x of [30, 101]) {
    brick(x, 109, 10, 5)
    brick(x + 11, 109, 9, 5)
    brick(x + 3, 103, 10, 5)
    brick(x + 2, 97, 7, 5)
  }
  for (let i = 0; i < 16; i++) {
    const x = 56 + rand(31), y = 106 + rand(17)
    box(x, y, 8, 5, '#282643')
    box(x + 1, y, 6, 3, '#5164a2')
    box(x + 1, y, 5, 1, '#98c4de')
  }
  line(44, 125, 68, 109, ink, 3)
  line(44, 125, 68, 109, '#b57539', 1)
  oval(69, 109, 2, 2, '#ffcb44')
  for (let i = 0; i < 19; i++) {
    const y = 111 + Math.round(i / 2)
    box(66 + i, y, 1, 9 - i % 4, '#741e38')
    box(66 + i, y, 1, 5, '#df3837')
    box(66 + i, y, 1, 1, '#ff8552')
  }
  for (let i = 0; i < 14; i++) brick(16 + rand(107), 128 + rand(12), 3 + rand(5), 2 + rand(3))
  if (frame === collapseFrames - 1) return canvas

  for (const { image, delay, drift } of parts) {
    const drop = Math.round(7 * Math.max(0, frame + 1 - delay) ** 2)
    const height = 140 - drop
    if (height <= 0) continue
    const shift = Math.round(drift * drop / 9)
    ctx.drawImage(image, 0, 0, image.width, height, shift, drop, image.width, height)
  }
  const t = frame / (collapseFrames - 1)
  ctx.globalAlpha = Math.min(1, (1 - t) * 2)
  for (let i = 0; i < 21; i++) {
    const x = 72 + (rand(100) - 50) * (0.8 + t * 0.5)
    const y = 129 - rand(18) - t * (15 + rand(31))
    const r = Math.round((8 + rand(10)) * Math.sin(Math.PI * (t + 0.1)))
    oval(x, y, r, r, '#a47150')
    oval(x, y - 2, r, r - 1, '#e1ae6d')
    oval(x - 1, y - 4, r - 2, r - 3, frame < 3 ? '#ffec9b' : '#f6d79d')
  }
  for (let i = 0; i < 26; i++) {
    const x = 72 + (rand(130) - 65) * (0.35 + t)
    const y = 106 + 30 * t - (32 + rand(60)) * 4 * t * (1 - t)
    brick(x, y, 3 + rand(5), 3 + rand(3))
  }
  return canvas
}
