import type { MaterialRecipe as Material } from '../content/materials.ts'
import { projection } from '../world.ts'
import {
  barrel, chimney, corner, door, gabled, longhouse, lookout, outlined, pane, pennant, planks, roofs,
  shingles, siteTile, thatch, timbered, log, face, arch, drop, wallSurface,
} from './architecture.ts'
import { gold, ink, light, roundTower, type Brush } from './masonry.ts'
import { sailTiles } from './sheet.ts'

function fence({ box, line }: Brush, x: number, y: number, count: number) {
  const span = (count - 1) * 5
  line(x, y - 5, x + span, y - 5 + span / 6, ink, 3)
  line(x, y - 4, x + span, y - 4 + span / 6, '#c98445', 1)
  for (let i = 0; i < count; i++) {
    const top = y + Math.round(i * 5 / 6)
    box(x + i * 5, top - 9, 4, 10, ink)
    box(x + i * 5 + 1, top - 8, 2, 8, '#dc9a58')
    box(x + i * 5 + 1, top - 8, 1, 8, '#ffd38e')
  }
}

function flowers({ box }: Brush, x: number, y: number, width: number) {
  box(x - 1, y - 1, width + 2, 4, ink)
  box(x, y, width, 2, '#9b5a33')
  for (let i = 0; i < width; i += 2) {
    box(x + i, y - 2, 2, 2, '#3b8b3f')
    box(x + i, y - 3 + i % 3, 1, 1, i % 4 ? '#ff6b7f' : '#fff3b0')
  }
}

export function hut(material: Material) {
  const tile = siteTile()
  const { box, line, oval } = tile
  const size = { width: 36, depth: 20 }
  const { x, y } = corner(size.width, size.depth)
  // Wattle walls under a heavy straw roof.
  const wall = (lit: string, dark: string, joint: string) => (a: number, b: number) =>
    a % 9 === 0 ? joint : (b + Math.floor(a / 9) * 2) % 4 === 3 ? joint : (b + a) % 5 ? lit : dark
  chimney(tile, 13, -27, 19)
  longhouse(tile, {
    x, y, ...size, height: 17, rise: 15, eave: 7,
    front: material === 'wood' ? wall('#d6a066', '#c08a55', '#8a5537') : wallSurface(material, 'lit'),
    side: material === 'wood' ? wall('#926049', '#805241', '#573541') : wallSurface(material, 'shaded'),
    roof: [thatch('lit'), thatch('shaded')], trim: '#ffe9a0',
  })
  // Rope lashing along the ridge.
  for (let i = 0; i < 7; i++) line(x + 12 + i * 5, y - 41 + i, x + 9 + i * 5, y - 36 + i, '#9b6336', 1)
  door(tile, x + 6, y + 1, 12, 17, '#a65a34', '#713a2c')
  pane(tile, x + 24, y - 8, 7, 6)
  flowers(tile, x + 23, y + 1, 9)
  for (const [dx, dy] of [[0, 0], [7, 1], [3, -5]]) log(tile, x - 9 + dx, y + 8 + dy, 5)
  fence(tile, 14, 13, 4)
  // A hatchet left in the chopping block.
  oval(-16, 19, 4, 2, ink)
  box(-20, 13, 9, 6, ink)
  box(-19, 14, 7, 5, '#935535')
  oval(-16, 13, 3, 1, '#efbd7b')
  line(-16, 11, -11, 5, ink, 3)
  line(-15, 11, -10, 6, '#c98445', 1)
  box(-17, 8, 4, 5, '#dce6ea')
  return tile.canvas
}

export function house(material: Material) {
  const tile = siteTile()
  const { box } = tile
  const size = { width: 30, depth: 20 }
  const { x, y } = corner(size.width, size.depth)
  gabled(tile, {
    x, y, ...size, height: 21, rise: 21, eave: 5,
    front: material === 'wood' ? timbered('lit', 10, 13, ['#ffe9bd', '#eecb98']) : wallSurface(material, 'lit'),
    side: material === 'wood' ? timbered('shaded', 7, 11, ['#b39282', '#a18278']) : wallSurface(material, 'shaded'),
    roof: [shingles(roofs.red, 'lit'), shingles(roofs.red, 'shaded')], trim: '#ffb56d',
  })
  chimney(tile, 13, -36, 11)
  door(tile, x + 3, y + 1, 11, 16, '#3f8f9b', '#25616f')
  pane(tile, x + 19, y - 8, 7, 7)
  flowers(tile, x + 18, y + 1, 9)
  pane(tile, x + 11, y - 25, 8, 8)
  // Whoever keeps watch upstairs has a crossbow.
  box(x + 12, y - 23, 6, 6, '#8e3b30')
  box(x + 13, y - 22, 4, 3, '#eab675')
  box(x + 9, y - 19, 10, 1, light)
  barrel(tile, 17, 12)
  fence(tile, -27, 12, 2)
  return tile.canvas
}

export function mill(material: Material) {
  const tile = siteTile()
  const { box, line } = tile
  const lit = wallSurface(material, 'lit'), shaded = wallSurface(material, 'shaded')
  outlined(tile, part => {
    for (let row = 0; row < 46; row++) {
      const r = 12 + row / 46 * 7
      for (let i = Math.ceil(-r); i <= r; i++) {
        const t = i / r, top = -44 + row + Math.round(5 * Math.sqrt(Math.max(0, 1 - t * t)))
        const color = (t < .25 ? lit : shaded)(i + 19, row)
        part.box(i, top, 1, 2, row === 31 ? '#6d4650' : color ?? '#6d4650')
      }
    }
  })
  outlined(tile, part => {
    for (let row = 0; row < 18; row++) {
      const r = Math.round(16 * Math.sin((row + 1) / 19 * Math.PI / 2))
      for (let i = -r; i <= r; i++) {
        const t = i / r
        part.box(i, -61 + row + Math.round(4 * Math.sqrt(Math.max(0, 1 - t * t))), 1, 2,
          row % 5 === 4 ? '#4e2a30' : t < -0.5 ? '#e0a566' : t < 0.25 ? '#c07a45' : '#864a33')
      }
    }
  })
  door(tile, -6, 3, 12, 17, '#a65a34', '#713a2c')
  pane(tile, -13, -18, 5, 7)
  pane(tile, 8, -20, 5, 7)
  for (const [sx, sy] of [[15, 9], [22, 11], [19, 5]]) {
    tile.oval(sx, sy, 5, 4, ink)
    tile.oval(sx, sy, 4, 3, '#dcb884')
    box(sx - 2, sy - 2, 3, 1, light)
    box(sx, sy - 5, 2, 2, '#a8683f')
  }
  line(-20, 10, -14, -2, ink, 3)
  line(-19, 10, -13, -2, '#c98445', 1)
  return tile.canvas
}

// The sails turn a quarter over one loop.
export function paintSails({ line, box, oval }: Brush, frame: number) {
  // Recover the horizontal foreshortening from the projected facade slope.
  const acrossScale = projection / Math.hypot(projection, drop(1))
  for (let arm = 0; arm < 4; arm++) {
    const angle = (arm + frame / sailTiles.frames) * Math.PI / 2 + 0.3
    const dx = Math.cos(angle), dy = Math.sin(angle)
    const at = (r: number, side: number): [number, number] => {
      const x = (r * dx - side * dy) * acrossScale
      return [x, r * dy + side * dx + drop(x)]
    }
    for (let r = 10; r <= 35; r++) {
      for (let s = 1; s <= 9; s++) {
        const [x, y] = at(r, s)
        box(x - 1, y - 1, 3, 3, ink)
      }
    }
    for (let r = 11; r <= 34; r += 0.5) {
      for (let s = 1; s <= 8; s += 0.5) {
        const [x, y] = at(r, s)
        const lath = Math.floor(r) % 6 === 0 || s > 7
        box(x, y, 1, 1, lath ? '#a8683f' : s < 4 ? '#fff6d8' : '#ecd5ac')
      }
    }
    line(0, 0, ...at(37, 0), ink, 3)
    line(0, 0, ...at(36, 0), '#d58a46', 1)
  }
  oval(0, 0, 4, 4, ink)
  oval(0, 0, 3, 3, gold)
  box(-1, -2, 2, 1, light)
}

export function manor(material: Material) {
  const tile = siteTile()
  const { box } = tile
  const size = { width: 56, depth: 26 }
  const { x, y } = corner(size.width, size.depth)
  const plaster = ['#ffe9bd', '#eecb98'] as const, shade = ['#b39282', '#a18278'] as const
  chimney(tile, -13, -56, 16)
  chimney(tile, 27, -49, 18)
  pennant(tile, 7, -53, 28, '#d93a3c', '#ff8a5c')
  const upper = material === 'wood' ? timbered('lit', 8, 19, plaster) : wallSurface(material, 'lit')
  const gable = material === 'wood' ? timbered('shaded', 7, 14, shade) : wallSurface(material, 'shaded')
  const lower = wallSurface(material, 'lit'), flank = wallSurface(material, 'shaded')
  longhouse(tile, {
    x, y, ...size, height: 40, rise: 19, eave: 6,
    front: (a, b) => b < 20 ? upper(a, b) : b < 22 ? '#4c2c38' : lower(a, b - 22),
    side: (a, b) => b < 39 ? gable(a, b) : b < 41 ? '#4c2c38' : flank(a, b - 41),
    roof: [shingles(roofs.slate, 'lit'), shingles(roofs.slate, 'shaded')], trim: '#dbeaf4',
  })
  // The porch wing covers the middle bay.
  gabled(tile, {
    x: x + 19, y: y + 11, width: 24, depth: 10, height: 30, rise: 17, eave: 4,
    front: (a, b) => b < 26 ? upper(a, b) : b < 28 ? '#4c2c38' : lower(a, b - 28),
    side: (a, b) => b < 12 ? gable(a, b) : flank(a, b),
    roof: [shingles(roofs.slate, 'lit'), shingles(roofs.slate, 'shaded')], trim: '#dbeaf4',
  })
  door(tile, x + 25, y + 13, 13, 19, '#b04a34', '#7b2d30')
  for (let i = 0; i < 3; i++) {
    box(x + 22 - i, y + 14 + i * 2, 19 + 2 * i, 4, ink)
    box(x + 23 - i, y + 14 + i * 2, 17 + 2 * i, 2, i ? '#c9a184' : light)
  }
  pane(tile, x + 27, y - 18, 8, 9)
  lookout(tile, x + 31, y - 9, 1)
  box(x + 25, y - 9, 13, 3, ink)
  box(x + 26, y - 9, 11, 1, light)
  for (const dx of [4, 11]) pane(tile, x + dx, y - 33 + Math.round(dx / 6), 4, 9)
  pane(tile, x + 6, y - 12, 7, 8)
  pane(tile, x + 47, y - 4, 5, 8)
  flowers(tile, x + 5, y - 2, 9)
  for (const [i, dx] of [62, 71].entries()) pane(tile, x + dx, y - 27 - i * 9, 4, 9)
  barrel(tile, -36, 17)
  barrel(tile, -29, 20)
  return tile.canvas
}

function spire(brush: Brush, x: number, y: number, radius: number, height: number) {
  outlined(brush, part => {
    for (let row = 0; row < height; row++) {
      const r = radius * (row + 1) / height
      const tuck = Math.round(0.36 * r)
      for (let i = Math.ceil(-r); i <= r; i++) {
        const t = i / r
        // Two of the four faces show, meeting on a crisp hip.
        const color = t < 0.3 ? (row % 5 === 4 ? '#3a2a68' : t < -0.7 ? '#c5a8ff' : '#8560cf') : row % 5 === 4 ? '#2b2050' : '#5a3d98'
        part.box(x + i, y - height + row + Math.round(tuck * (1 - Math.abs(t - 0.3))), 1, 2, color)
      }
    }
  })
  brush.box(x - 1, y - height - 10, 3, 12, ink)
  brush.box(x, y - height - 9, 1, 10, gold)
  brush.box(x - 4, y - height - 7, 9, 3, ink)
  brush.box(x - 3, y - height - 6, 7, 1, gold)
}

export function abbey(material: Material) {
  const tile = siteTile()
  const { box, oval } = tile
  const lit = wallSurface(material, 'lit'), shaded = wallSurface(material, 'shaded')
  const y = 8
  // Nave, then the bell tower beside its door.
  gabled(tile, {
    x: -14, y, width: 34, depth: 32, height: 28, rise: 27, eave: 4, front: lit, side: shaded,
    roof: [shingles(roofs.violet, 'lit'), shingles(roofs.violet, 'shaded')], trim: light,
  })
  for (const dx of [26, 37, 48]) {
    const top = y - 9 - dx + 19
    box(dx - 4, top - 11, 4, 16, ink)
    box(dx - 3, top - 10, 2, 14, '#b08c86')
    pane(tile, dx + 2, top - 9, 3, 9)
  }
  door(tile, -4, y + 2, 15, 20, '#b04a34', '#7b2d30')
  const rose = { x: 3, y: y - 32 }
  oval(rose.x, rose.y, 8, 8, ink)
  oval(rose.x, rose.y, 7, 7, light)
  oval(rose.x, rose.y, 5, 5, '#3a2a68')
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4
    box(rose.x + 4 * Math.cos(a) - 0.5, rose.y + 4 * Math.sin(a) - 0.5, 2, 2, ['#ff6a5c', gold, '#58d5e8', '#9cf07a'][i % 4])
  }
  oval(rose.x, rose.y, 1, 1, '#fff6d8')
  outlined(tile, part => {
    face(part, -20, y + 6 - 68, [11, -11], [0, 68], shaded)
    face(part, -38, y + 3 - 68, [18, 3], [0, 68], lit)
    for (const row of [-66, -44, -3]) {
      face(part, -39, y + row, [20, 3.3], [0, 4], (_, b) => b ? '#c39a80' : light)
      face(part, -19, y + row + 3, [11, -11], [0, 4], () => '#84697a')
    }
  })
  arch(tile, -35, y - 47, 12, 15, light, '#3a2a68')
  oval(-29, y - 53, 3, 3, ink)
  oval(-29, y - 54, 2, 3, gold)
  box(-30, y - 51, 3, 1, light)
  pane(tile, -31, y - 28, 4, 10)
  spire(tile, -24, y - 58, 19, 36)
  for (const [gx, gy] of [[-36, 21], [-27, 24]]) {
    oval(gx, gy - 6, 3, 3, ink)
    box(gx - 3, gy - 6, 7, 8, ink)
    oval(gx, gy - 6, 2, 2, '#cfc6cc')
    box(gx - 2, gy - 6, 5, 7, '#a79aa9')
    box(gx - 1, gy - 5, 3, 1, '#6b5972')
  }
  return tile.canvas
}

export function watchtower(material: Material) {
  const tile = siteTile()
  const { box, line, oval } = tile
  roundTower(tile, 0, -50, 13, 52, material)
  for (const [sx, sy] of [[-7, -34], [4, -26], [-3, -14]]) {
    box(sx - 1, sy, 4, 10, '#8a6464')
    box(sx, sy + 1, 2, 8, ink)
    box(sx - 2, sy + 4, 6, 2, ink)
  }
  door(tile, -5, 8, 11, 16, '#a65a34', '#713a2c')
  // Timber gallery on struts, wider than the shaft.
  for (const side of [-1, 1]) {
    line(side * 13 - 1, -36, side * 19 - 1, -47, ink, 4)
    line(side * 13, -36, side * 19, -47, '#a8683f', 2)
  }
  const wood = planks('lit'), dark = planks('shaded')
  outlined(tile, part => {
    for (let i = -20; i <= 20; i++) {
      const top = -60 + Math.round(8 * Math.sqrt(1 - (i / 20.5) ** 2))
      for (let b = 0; b < 13; b++) {
        const color = b === 0 ? '#ffcf8c' : b === 11 ? '#4f2d35' : (i < 7 ? wood : dark)(i + 20, b)
        if (color) part.box(i, top + b, 1, 1, color)
      }
    }
  })
  lookout(tile, -10, -57, -1)
  lookout(tile, 4, -54, 1)
  for (let i = -20; i <= 20; i++) {
    const top = -58 + Math.round(8 * Math.sqrt(1 - (i / 20.5) ** 2))
    box(i, top - 1, 1, 7, i % 5 === 0 ? '#4f2d35' : i < 7 ? '#c98445' : '#7d4a3d')
    box(i, top - 1, 1, 1, '#ffcf8c')
  }
  for (const px of [-19, 18]) {
    box(px - 1, -76, 4, 21, ink)
    box(px, -76, 2, 20, '#b87339')
  }
  outlined(tile, part => {
    for (let row = 0; row < 24; row++) {
      const r = Math.round(25 * ((row + 1) / 24) ** 0.9)
      for (let i = -r; i <= r; i++) {
        const t = i / r
        const color = row % 5 === 4 ? '#742138' : t < -0.55 ? '#ff8d57' : t < 0.25 ? '#e4483c' : '#b52e3a'
        part.box(i, -97 + row + Math.round(0.3 * r * Math.sqrt(Math.max(0, 1 - t * t))), 1, 2, color)
      }
    }
  })
  pennant(tile, 0, -94, 14, '#ffbc38', '#fff0bd')
  oval(-19, 7, 3, 2, ink)
  for (const [ax, ay] of [[-21, -2], [-19, -4], [-17, -2]]) {
    line(ax, ay, -19, 6, '#ffcb55', 1)
    box(ax - 1, ay - 1, 2, 3, '#ff5a45')
  }
  barrel(tile, -19, 13)
  return tile.canvas
}
