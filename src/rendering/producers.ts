import type { MaterialRecipe as Material } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import { arch, barrel, corner, drop, face, gabled, longhouse, outlined, pennant, roofs, shingles, siteTile, wallSurface, type Roofing } from './architecture.ts'
import { horn } from './crests.ts'
import { gold, ink, light } from './masonry.ts'

const charred = ['#d27659', '#875268', '#5b3e59', '#34283f'] as const
const clay = ['#a66559', '#713c54', '#503247', '#301f35'] as const
function shell(material: Material, demon: boolean, roof: Roofing) {
  const front = wallSurface(material, 'lit'), side = wallSurface(material, 'shaded')
  const colors = demon ? charred : roof
  return { front, side, roof: [shingles(colors, 'lit'), shingles(colors, 'shaded')] as const, trim: colors[0] }
}

export function stables(material: Material, race: Race) {
  const tile = siteTile(), { box, line, oval } = tile
  const demon = race === 'demons'
  const w = 55, d = 22
  const { x, y } = corner(w, d)
  longhouse(tile, { ...shell(material, demon, roofs.green), x, y, width: w, depth: d, height: 24, rise: 15, eave: 5 })
  for (const [i, dx] of [5, 23, 41].entries()) {
    const floor = y + drop(dx) + 2
    arch(tile, x + dx, floor, 12, 19, demon ? '#77475b' : '#c69056', '#342533')
    const bx = x + dx + 5
    oval(bx, floor - 8, 4, 5, demon ? '#a64b51' : '#a66a42')
    oval(bx - 1, floor - 6, 3, 3, demon ? '#e27042' : '#e5b477')
    box(bx - 3, floor - 12, 2, 4, '#322838')
    box(bx + 1, floor - 12, 2, 4, '#322838')
    box(bx + 1, floor - 9, 1, 1, demon ? '#fff29b' : ink)
    line(bx - 6, floor - 2, bx + 5, floor, '#5d3c3a', 2)
    if (i !== 2) box(x + dx + 14, floor - 10, 2, 13, '#ae764e')
  }
  if (demon) {
    horn(tile, 19, -31, .75, .2, 21)
    horn(tile, -21, -28, -.8, -.1, 17)
    for (const dx of [-28, 27, 38]) {
      line(dx, 15, dx-4, 4, ink, 5)
      line(dx, 14, dx-4, 3, '#ad6270', 2)
    }
  } else {
    pennant(tile, -13, -40, 20, '#408d76', '#a8dec0')
    barrel(tile, 28, 13)
    line(-33, 13, 30, 23, ink, 3)
    line(-33, 12, 30, 22, '#bc8a55', 1)
    for (const dx of [-31, -15, 17, 29]) line(dx, 15 + drop(dx), dx, 9 + drop(dx), '#d9ac68', 2)
  }
  return tile.canvas
}

export function aviary(material: Material, race: Race) {
  const tile = siteTile(), { line, box } = tile
  const demon = race === 'demons'
  const walls = shell(material, demon, roofs.slate)
  gabled(tile, { ...walls, x: -27, y: 13, width: 37, depth: 19, height: 26, rise: 17, eave: 4 })
  arch(tile, -19, 13, 14, 21, demon ? '#a65e65' : light, '#342037')
  outlined(tile, part => {
    face(part, -27, -39, [30, 5], [21, -19], (a,b) => (a+b) % 7 === 0 ? walls.trim : demon ? '#56364e' : '#a78155')
    face(part, -27, -39, [30, 5], [0, 4], walls.front)
    face(part, 3, -34, [21,-19], [0,4], walls.side)
  })
  line(-25, -36, -22, -6, ink, 5)
  line(-24, -36, -21, -6, walls.trim, 2)
  line(20, -48, 9, -17, ink, 5)
  line(19, -48, 8, -17, walls.trim, 2)
  line(-26, -40, 19, -57, ink, 3)
  if (demon) {
    horn(tile, 16, -49, .9, .18, 19)
    horn(tile, -25, -41, -.8, -.1, 20)
    for (let i = 0; i < 4; i++) {
      line(-22 + i*11, -42-i*4, -18+i*11, -33-i*4, '#aa625c', 2)
      box(-19+i*11, -36-i*4, 2, 2, '#ffc060')
    }
  } else {
    outlined(tile, part => {
      face(part, -28, -56, [19, -9], [16, 8], (a,b) => (a + b) % 8 ? '#6aaeb2' : '#a5d6cd')
      face(part, -12, -48, [19, -9], [16, 8], (a,b) => (a + b) % 8 ? '#c1ae68' : '#f1dfa0')
    })
    line(-29,-54,-35,-42,tealShade,2)
    line(-35,-42,-37,-43,tealShade,2)
    pennant(tile, 24, -47, 21, '#54a0ac', '#d2f3dd')
  }
  return tile.canvas
}

const tealShade = '#246d78'

export function menagerie(material: Material, race: Race) {
  const tile = siteTile(), { oval, box, line } = tile
  const demon = race === 'demons'
  const w = 64, d = 27
  const { x, y } = corner(w, d)
  const walls = shell(material, demon, roofs.brown)
  longhouse(tile, { ...walls, x, y, width: w, depth: d, height: 39, rise: 18, eave: 5 })
  const ox = x + 10, oy = y + 9
  gabled(tile, { ...walls, x: ox, y: oy, width: 42, depth: 11, height: 42, rise: 24, eave: 4 })
  arch(tile, ox + 7, oy + 2, 29, 34, demon ? '#955465' : '#e0b778', demon ? '#4f2237' : '#4b3040')
  if (demon) {
    oval(ox + 22, oy - 14, 11, 6, '#992e39')
    oval(ox + 22, oy - 14, 8, 4, '#e34b35')
    for (let i = 0; i < 7; i++) {
      const y = oy - 16 + Math.round(drop(i * 4))
      line(ox+10+i*4, y-2, ox+11+i*4, y+5, i % 2 ? '#f58b52' : '#ffcb75', 2)
    }
    horn(tile, ox + 43, oy - 42, 1, .2, 31)
    horn(tile, ox + 1, oy - 36, -.8, -.1, 31)
    horn(tile, ox + 22, oy - 62, .2, .4, 17)
  } else {
    for (const dx of [17, 30]) line(ox + dx, oy - 32, ox + dx + 1, oy - 15, '#c2adb1', 2)
    oval(ox + 22, oy - 21, 8, 12, '#7b482f')
    oval(ox + 20, oy - 22, 6, 10, '#c38646')
    oval(ox + 22, oy - 14, 12, 5, ink)
    oval(ox + 22, oy - 16, 11, 4, gold)
    oval(ox + 23, oy - 14, 8, 2, '#6d4236')
    box(ox + 22, oy - 13, 3, 3, '#eca35d')
    pennant(tile, ox + 27, oy - 65, 17, '#246d78', '#bee5cf')
  }
  for (let i = 0; i < 4; i++) line(x + 4, y + 10 + i*2, x + 53, y + 17 + i*2, i % 2 ? walls.trim : ink, 1)
  return tile.canvas
}

export function cauldron(material: Material) {
  const tile = siteTile(), { box, oval, line } = tile
  const walls = shell(material, true, clay)
  outlined(tile, part => {
    face(part, -27, -5, [42,7], [18,-16], walls.side)
    face(part, -27, -5, [42,7], [0,9], walls.front)
    face(part, 15, 2, [18,-16], [0,9], walls.side)
  })
  for (const [x,y] of [[17,-17],[-17,-9],[12,3]]) {
    line(x,y,x-5,y+11,ink,7)
    line(x-1,y,x-6,y+9,'#a86655',4)
  }
  for (let row = 0; row <= 27; row++) {
    const t = row / 28, r = Math.round(14 + 10 * Math.sin(Math.PI * t))
    const y = -42 + row
    oval(0,y,r+1,8,ink)
    oval(-1,y,r,7,'#56384d')
    oval(-4,y,r-5,6,'#995657')
    box(-r+4,y,3,3,'#b67a68')
  }
  oval(0,-39,26,13,ink)
  oval(0,-40,24,11,'#aa7263')
  oval(0,-40,21,8,'#612d46')
  oval(1,-39,19,6,'#ff732d')
  oval(-2,-39,14,4,'#ffad44')
  for (const [x,y,r] of [[-12,-41,2],[0,-39,4],[8,-42,3],[-1,-46,2],[5,-52,1]]) {
    oval(x,y,r,r,'#ffd77b')
    box(x-1,y-1,2,1,light)
  }
  horn(tile,-24,-37,-.7,-.1,14)
  horn(tile,22,-42,.7,.1,10)
  return tile.canvas
}
