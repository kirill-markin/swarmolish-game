import type { MaterialRecipe as Material } from '../content/materials.ts'
import {
  arch, banner, barrel, chimney, corner, crate, door, face, gabled, log, longhouse, lookout, outlined, pane,
  pennant, planks, roofs, shingles, siteTile, timbered, wallSurface,
} from './architecture.ts'
import { battlement, gold, ink, light, type Brush } from './masonry.ts'

function spears({ box, line }: Brush, x: number, y: number) {
  for (let i = 0; i < 4; i++) {
    line(x + i * 4, y, x + i * 4 + 1, y - 21, ink, 3)
    line(x + i * 4 + 1, y, x + i * 4 + 2, y - 21, '#c98445', 1)
    box(x + i * 4, y - 27, 4, 7, ink)
    box(x + i * 4 + 1, y - 26, 2, 5, '#e4eef5')
  }
  box(x - 3, y - 11, 21, 4, ink)
  box(x - 2, y - 10, 19, 2, '#9b5a33')
}

function shield({ oval, box }: Brush, x: number, y: number) {
  oval(x, y, 5, 5, ink)
  oval(x, y, 4, 4, '#d93a3c')
  oval(x - 1, y - 1, 2, 2, '#ff8a5c')
  box(x - 1, y - 4, 2, 9, gold)
  box(x - 4, y - 1, 9, 2, gold)
}

function dummy({ box, oval, line }: Brush, x: number, y: number) {
  box(x - 1, y - 18, 3, 19, ink)
  box(x, y - 18, 1, 18, '#a8683f')
  line(x - 8, y - 13, x + 7, y - 15, ink, 3)
  line(x - 8, y - 12, x + 7, y - 14, '#c98445', 1)
  oval(x, y - 11, 5, 6, ink)
  oval(x, y - 11, 4, 5, '#efbd55')
  oval(x, y - 11, 2, 2, '#d93a3c')
  oval(x, y - 20, 4, 4, ink)
  oval(x, y - 20, 3, 3, '#f7d98d')
  box(x - 2, y - 21, 2, 1, ink)
  box(x + 1, y - 21, 2, 1, ink)
}

// A recruit in full plate waits in the lit doorway.
function recruit({ box, oval }: Brush, x: number, y: number) {
  box(x - 5, y - 13, 11, 14, ink)
  box(x - 4, y - 12, 9, 9, '#a6a0ad')
  box(x - 4, y - 12, 4, 8, '#e4e2ea')
  box(x - 2, y - 12, 4, 12, '#d93a3c')
  oval(x, y - 16, 5, 5, ink)
  oval(x, y - 16, 4, 4, '#bbb8b1')
  box(x - 3, y - 17, 7, 2, ink)
  box(x - 1, y - 19, 2, 7, gold)
  box(x - 2, y - 23, 6, 4, ink)
  box(x - 1, y - 23, 5, 3, '#f0473c')
}

export function barracks(material: Material) {
  const tile = siteTile()
  const { box } = tile
  const size = { width: 50, depth: 24 }
  const { x, y } = corner(size.width, size.depth)
  const wood = planks('lit'), dark = planks('shaded'), lit = wallSurface(material, 'lit'), shaded = wallSurface(material, 'shaded')
  chimney(tile, 20, -36, 16)
  pennant(tile, -14, -43, 23, '#ef4136', '#ff8a5c')
  longhouse(tile, {
    x, y, ...size, height: 27, rise: 18, eave: 6,
    front: (a, b) => material === 'wood' && b < 14 ? wood(a, b) : lit(a, b - 14), side: (a, b) => material === 'wood' && b < 32 ? dark(a, b) : shaded(a, b - 32),
    roof: [shingles(roofs.red, 'lit'), shingles(roofs.red, 'shaded')], trim: '#ffb56d',
  })
  // The drill hall gate juts out so recruits can march straight to their post.
  gabled(tile, {
    x: x + 13, y: y + 8, width: 26, depth: 8, height: 26, rise: 17, eave: 4, front: lit, side: shaded,
    roof: [shingles(roofs.red, 'lit'), shingles(roofs.red, 'shaded')], trim: '#ffb56d',
  })
  arch(tile, x + 17, y + 9, 19, 25, light, '#7c3a30')
  box(x + 20, y - 10, 13, 12, '#c8642f')
  box(x + 22, y - 12, 9, 8, '#ffb347')
  recruit(tile, x + 26, y + 10)
  shield(tile, x + 26, y - 24)
  for (const bx of [x + 6, x + 45]) banner(tile, bx, y - 21 + Math.round((bx - x) / 6), 17, '#ef4136', '#a32a39')
  for (const [i, dx] of [55, 63].entries()) pane(tile, x + dx, y - 14 - i * 8, 4, 8)
  spears(tile, 13, 17)
  dummy(tile, -34, 17)
  return tile.canvas
}

function cross({ box }: Brush, x: number, y: number, size: number) {
  const arm = Math.round(size / 3)
  box(x - arm - 1, y - size - 1, 2 * arm + 3, 2 * size + 3, ink)
  box(x - size - 1, y - arm - 1, 2 * size + 3, 2 * arm + 3, ink)
  box(x - arm, y - size, 2 * arm + 1, 2 * size + 1, '#1cab83')
  box(x - size, y - arm, 2 * size + 1, 2 * arm + 1, '#1cab83')
  box(x - arm, y - size, 1, 2 * size + 1, '#8ff0b0')
  box(x - size, y - arm, 2 * size + 1, 1, '#8ff0b0')
}

function bed({ box }: Brush, x: number, y: number, sheet: string) {
  box(x - 1, y - 8, 15, 9, ink)
  box(x, y - 5, 13, 5, '#8a4d30')
  box(x, y - 6, 13, 4, '#fff6df')
  box(x + 5, y - 6, 8, 5, sheet)
  box(x, y - 8, 4, 3, '#eab675')
  box(x, y - 9, 4, 2, '#fff6df')
}

export function hospital(material: Material) {
  const tile = siteTile()
  const { box, line, oval } = tile
  const size = { width: 50, depth: 24 }
  const { x, y } = corner(size.width, size.depth)
  const white = ['#fffaf0', '#e9e2d4'] as const, shade = ['#bcb0b6', '#a89aa5'] as const
  chimney(tile, 21, -38, 16)
  longhouse(tile, {
    x, y, ...size, height: 28, rise: 19, eave: 6,
    front: material === 'wood' ? timbered('lit', 12, 28, white) : wallSurface(material, 'lit'),
    side: material === 'wood' ? timbered('shaded', 8, 15, shade) : wallSurface(material, 'shaded'),
    roof: [shingles(roofs.green, 'lit'), shingles(roofs.green, 'shaded')], trim: '#dcffe6',
  })
  // The ward is open at the front, with patients in both beds.
  outlined(tile, part => {
    face(part, x + 4, y - 17, [27, 4.5], [0, 19], (_, b) => b < 13 ? '#5d4454' : '#9b6d55')
    part.box(x + 6, y - 15, 24, 1, '#ffd98a')
  })
  bed(tile, x + 5, y - 1, '#47b98f')
  bed(tile, x + 17, y + 2, '#5c9fd6')
  for (const dx of [4, 17, 30]) {
    box(x + dx - 1, y - 17 + Math.round(dx / 6), 3, 19, ink)
    box(x + dx, y - 17 + Math.round(dx / 6), 1, 19, '#c98445')
  }
  door(tile, x + 35, y + 7, 12, 18, '#2f9d7e', '#1b6b61')
  // Gable sign over the ward.
  gabled(tile, {
    x: x + 7, y: y - 17, width: 24, depth: 9, height: 6, rise: 18, eave: 3,
    front: () => '#fffaf0', side: () => '#bcb0b6',
    roof: [shingles(roofs.green, 'lit'), shingles(roofs.green, 'shaded')], trim: '#dcffe6',
  })
  cross(tile, x + 19, y - 25, 6)
  for (const [i, dx] of [55, 64].entries()) pane(tile, x + dx, y - 14 - i * 9, 5, 8)
  // Herb garden, water trough and a stretcher.
  box(13, 12, 22, 8, ink)
  box(14, 13, 20, 6, '#70452f')
  for (let i = 0; i < 6; i++) {
    box(15 + i * 3, 10 + i % 2 * 3, 2, 4, '#3f9a48')
    box(15 + i * 3, 9 + i % 2 * 3, 2, 2, ['#fff3b0', '#c78cff', '#8ff0b0'][i % 3])
  }
  line(-38, 14, -20, 19, ink, 6)
  line(-38, 15, -20, 20, '#fff6df', 4)
  line(-41, 13, -17, 20, '#a8683f', 1)
  line(-41, 18, -17, 25, '#a8683f', 1)
  oval(-7, 20, 4, 4, ink)
  oval(-7, 20, 3, 3, '#47b98f')
  box(-8, 14, 3, 4, ink)
  box(-7, 14, 1, 3, '#dcffe6')
  box(-9, 18, 2, 2, '#dcffe6')
  return tile.canvas
}

export function workshop(material: Material) {
  const tile = siteTile()
  const { box, line, oval } = tile
  const size = { width: 50, depth: 24 }
  const { x, y } = corner(size.width, size.depth)
  const wood = wallSurface(material, 'lit'), dark = wallSurface(material, 'shaded')
  chimney(tile, 15, -34, 22)
  longhouse(tile, {
    x, y, ...size, height: 25, rise: 16, eave: 7,
    front: wood, side: dark,
    roof: [shingles(roofs.brown, 'lit'), shingles(roofs.brown, 'shaded')], trim: '#ffcf8c',
  })
  // Wide open front: forge on the left, joiner's bench on the right.
  outlined(tile, part => face(part, x + 3, y - 18, [44, 7.3], [0, 19], (_, b) => b < 14 ? '#4a2c3c' : '#7c5147'))
  box(x + 6, y - 11, 14, 13, ink)
  box(x + 7, y - 10, 12, 11, '#8a6464')
  box(x + 7, y - 10, 12, 2, '#d2a688')
  box(x + 9, y - 7, 8, 7, ink)
  box(x + 10, y - 5, 6, 5, '#ff7826')
  box(x + 11, y - 4, 4, 3, '#ffe36b')
  box(x + 27, y - 5, 17, 4, ink)
  box(x + 28, y - 4, 15, 2, '#e8a662')
  for (const dx of [28, 41]) box(x + dx, y - 1, 2, 7, '#8a4d30')
  line(x + 30, y - 8, x + 40, y - 9, '#dce6ea', 2)
  box(x + 39, y - 11, 4, 4, '#d93a3c')
  for (const dx of [3, 23, 46]) {
    box(x + dx - 2, y - 18 + Math.round(dx / 6), 5, 20, ink)
    box(x + dx - 1, y - 18 + Math.round(dx / 6), 3, 19, '#b87339')
    box(x + dx - 1, y - 18 + Math.round(dx / 6), 1, 19, '#ffcf8c')
  }
  // Anvil, cart wheel, lumber and a hoist for dressed stone.
  box(-13, 15, 7, 7, ink)
  box(-12, 16, 5, 5, '#8a4d30')
  box(-17, 9, 15, 6, ink)
  box(-16, 10, 12, 3, '#a9b0c3')
  box(-16, 10, 12, 1, '#f3f7fb')
  oval(-34, 13, 8, 8, ink)
  oval(-34, 13, 7, 7, '#c98445')
  oval(-34, 13, 5, 5, '#5b3132')
  line(-40, 13, -29, 13, '#e8a662', 1)
  line(-34, 7, -34, 19, '#e8a662', 1)
  oval(-34, 13, 1, 1, gold)
  for (const [dx, dy] of [[0, 0], [2, -5], [6, 2]]) log(tile, 17 + dx, 16 + dy, 16)
  line(37, 5, 37, -40, ink, 4)
  line(38, 5, 38, -40, '#b87339', 2)
  line(38, -40, 54, -33, ink, 4)
  line(38, -39, 54, -32, '#e8a662', 2)
  line(53, -31, 53, -16, '#fff1be', 1)
  box(48, -17, 12, 9, ink)
  box(49, -16, 10, 7, '#d2a688')
  box(49, -16, 10, 2, light)
  return tile.canvas
}

export function arsenal(material: Material) {
  const tile = siteTile()
  const { box, line, oval } = tile
  const lit = wallSurface(material, 'lit'), shaded = wallSurface(material, 'shaded')
  const w = 48, d = 26
  const { x, y } = corner(w, d)
  // A squat stone vault behind a crenellated parapet.
  outlined(tile, part => {
    face(part, x + w, y + w / 6 - 38, [d, -d], [0, 38], shaded)
    face(part, x, y - 38, [w, w / 6], [0, 38], lit)
    face(part, x, y - 38, [w, w / 6], [d, -d], (a, b) => (a + b) % 8 ? '#7d6477' : '#5f4a63')
    for (const row of [-31, -5]) {
      face(part, x, y + row, [w, w / 6], [0, 4], (_, b) => b ? '#c39a80' : light)
      face(part, x + w, y + w / 6 + row, [d, -d], [0, 4], () => '#84697a')
    }
  })
  gabled(tile, {
    x: x + 14, y: y - 40, width: 26, depth: 14, height: 5, rise: 16, eave: 3, front: lit, side: shaded,
    roof: [shingles(roofs.violet, 'lit'), shingles(roofs.violet, 'shaded')], trim: '#e3d3ff',
  })
  lookout(tile, x + 8, y - 37, -1)
  lookout(tile, x + 57, y - 42, 1)
  for (let i = 0; i < 5; i++) battlement(tile, x + i * 10, y - 45 + Math.round(i * 10 / 6), 7, 4, 6)
  for (let i = 0; i < 3; i++) battlement(tile, x + w + 3 + i * 9, y - 40 - i * 9, 5, 4, 6)
  arch(tile, x + 13, y + 5, 23, 25, light, '#5b3b7e')
  for (let i = 0; i < 17; i++) {
    const top = y - 12 + Math.round(i / 6)
    box(x + 16 + i, top, 1, 18, i % 4 === 3 ? '#3a2a68' : i < 8 ? '#8560cf' : '#6544a8')
    for (const row of [3, 12]) box(x + 16 + i, top + row, 1, 2, '#c8c3d6')
  }
  box(x + 24, y - 12, 1, 19, ink)
  oval(x + 22, y - 2, 1, 1, gold)
  oval(x + 27, y - 1, 1, 1, gold)
  // Crossed blades mark the vault.
  for (const side of [-1, 1]) {
    line(x + 24 - side * 8, y - 33, x + 24 + side * 7, y - 20, ink, 4)
    line(x + 24 - side * 7, y - 32, x + 24 + side * 6, y - 21, '#f3f7fb', 2)
    line(x + 24 + side * 3, y - 19, x + 24 + side * 8, y - 24, gold, 2)
  }
  for (const [i, dx] of [55, 66].entries()) {
    box(x + dx, y - 17 - i * 11, 3, 10, ink)
    box(x + dx + 1, y - 16 - i * 11, 1, 7, '#ed7432')
  }
  // Ready ammunition: shot, bolts and a rack of swords.
  for (const [dx, dy] of [[-4, 0], [4, 1], [0, -6]]) {
    oval(-33 + dx, 17 + dy, 4, 4, ink)
    oval(-33 + dx, 17 + dy, 3, 3, '#5d5a75')
    box(-35 + dx, 15 + dy, 2, 2, '#c8c3d6')
  }
  crate(tile, 15, 19, 11)
  for (let i = 0; i < 4; i++) {
    line(17 + i * 2, 8, 16 + i * 3, 1, '#ffcb55', 1)
    box(15 + i * 3, 0, 3, 3, '#ff5a45')
  }
  barrel(tile, 34, 12)
  for (const dx of [-1, 2]) {
    line(33 + dx, 2, 33 + dx * 3, -9, ink, 3)
    line(34 + dx, 2, 34 + dx * 3, -9, '#f3f7fb', 1)
    box(32 + dx * 2, -2, 5, 2, gold)
  }
  return tile.canvas
}
