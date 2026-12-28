import { siteRecipes } from '../content/building-art.ts'
import { materialRecipes, type MaterialRecipe as Material } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import { aviary, cauldron, menagerie, stables } from './producers.ts'
import { hellworks } from './hellworks.ts'
import { site } from './architecture.ts'
import { breakTop, crack, paintDamage, paintTowerCollapse, stones } from './damage.ts'
import { arsenal, barracks, hospital, workshop } from './garrison.ts'
import { gold, ink, light, type Brush } from './masonry.ts'
import { directions } from './troop.ts'
import {
  arrival, badges, badgeSize, badgeTile, boltTiles, meterTile, sailTiles, siteDamageX, siteFrames, smoke,
  type Badge, type OutpostRecipe,
} from './sheet.ts'
import { abbey, house, hut, manor, mill, paintSails, watchtower } from './village.ts'

const painters: Record<OutpostRecipe, (material: Material, race: Race) => OffscreenCanvas> = {
  hut, house, mill: (material, race) => race === 'demons' ? cauldron(material) : mill(material),
  manor, abbey, watchtower, barracks, hospital, workshop, arsenal, stables, aviary, menagerie,
}
const rubble: Record<OutpostRecipe, readonly string[]> = {
  hut: ['#d6a066', '#efbd55', '#a8683f', '#8a5537'],
  house: ['#ffe9bd', '#e4483c', '#a8683f', '#b52e3a'],
  mill: ['#fff0ca', '#a8643c', '#e2bd92', '#a38283'],
  manor: ['#efd09c', '#6f8fbb', '#a8683f', '#dcb58c'],
  abbey: ['#efd09c', '#8560cf', '#dcb58c', '#a08180'],
  watchtower: ['#e3c69d', '#e4483c', '#c98445', '#b49284'],
  barracks: ['#e4483c', '#c98445', '#dcb58c', '#892338'],
  hospital: ['#fffaf0', '#2fae83', '#a8683f', '#bcb0b6'],
  workshop: ['#a8643c', '#c98445', '#8a4d30', '#e8a662'],
  arsenal: ['#efd09c', '#8560cf', '#a08180', '#dcb58c'],
  stables: ['#b88d5a', '#7da99d', '#a8683f', '#865b47'],
  aviary: ['#c5a176', '#6fa09e', '#e4cb93', '#547097'],
  menagerie: ['#9e7d72', '#ac6a43', '#c99a60', '#543b4b'],
}
// Chimney tops, relative to the ground point.
export const chimneys: Partial<Record<OutpostRecipe, readonly (readonly [number, number])[]>> = {
  hut: [[18, -49]], house: [[18, -50]], manor: [[-8, -75], [32, -70]],
  barracks: [[25, -55]], hospital: [[26, -57]], workshop: [[20, -59]],
}

const palette: Record<Badge, readonly [string, string, string]> = {
  barracks: ['#ff7842', '#dc3435', '#892338'],
  hospital: ['#8ff0b0', '#1cab83', '#12615f'],
  workshop: ['#ffcf8c', '#c98445', '#7c4630'],
  arsenal: ['#ce9bff', '#824cc8', '#4b317f'],
  watchtower: ['#8fd0ff', '#4f7fc4', '#2e4a86'],
  house: ['#ffe58a', '#d99b41', '#8a5537'],
}

function emblem({ box, line, oval }: Brush, kind: Badge) {
  const [shine, color, shade] = palette[kind]
  oval(0, 0, 9, 9, ink)
  oval(0, 0, 7, 7, shade)
  oval(-1, -1, 6, 6, color)
  if (kind === 'barracks') {
    box(-2, -8, 8, 4, '#fa4639')
    box(-1, -8, 6, 1, gold)
    oval(0, 0, 6, 5, ink)
    oval(0, 0, 5, 4, '#bbb8b1')
    box(-4, 0, 9, 6, ink)
    box(-5, 1, 2, 4, '#eab675')
    box(4, 1, 2, 4, '#eab675')
    box(-6, -2, 13, 2, light)
    box(-1, -5, 3, 10, gold)
  } else if (kind === 'hospital') {
    box(-3, -7, 7, 15, '#074843')
    box(-7, -3, 15, 7, '#074843')
    box(-2, -6, 5, 13, shine)
    box(-6, -2, 13, 5, shine)
    box(-2, -6, 4, 11, '#efffce')
    box(-6, -2, 12, 3, '#efffce')
  } else if (kind === 'workshop') {
    line(4, 5, -2, -2, ink, 4)
    line(4, 5, -2, -2, '#fff0bd', 2)
    box(-7, -7, 10, 7, ink)
    box(-6, -6, 8, 5, '#a9b0c3')
    box(-6, -6, 8, 2, '#f3f7fb')
  } else if (kind === 'arsenal') {
    for (const y of [-6, 0]) {
      for (const side of [-1, 1]) {
        line(-1, y + 1, side * 5 - 1, y + 4, ink, 3)
        line(-1, y, side * 5 - 1, y + 3, gold, 3)
        line(0, y, side * 5, y + 3, light, 1)
      }
    }
  } else if (kind === 'watchtower') {
    line(-5, 5, 4, -4, ink, 4)
    line(-5, 5, 4, -4, '#fff0bd', 2)
    box(1, -7, 6, 6, ink)
    box(2, -6, 4, 4, '#f3f7fb')
    box(-7, 3, 5, 5, '#d93a3c')
  } else {
    for (let i = 0; i < 6; i++) box(-i - 1, i - 7, 2 * i + 3, 1, i < 5 ? '#e4483c' : ink)
    box(-5, -1, 11, 8, ink)
    box(-4, -1, 9, 7, '#ffe9bd')
    box(-1, 1, 3, 5, '#7c4630')
  }
}

// Knock out part of the roofline, following the silhouette of the building.
function cave(tile: Brush, from: number, to: number, depth: number) {
  const { width, height } = tile.canvas
  const { data } = tile.ctx.getImageData(0, 0, width, height)
  for (let x = from; x < to; x += 5) {
    let top = 0
    while (top < height && !data[(top * width + x + 2) * 4 + 3]) top++
    const bite = depth + (x * 7) % 9
    if (top + bite < site.y - 12) breakTop(tile, x, [top + bite])
  }
}

export function paintOutposts(brush: Brush, race: Race) {
  const { ctx } = brush
  for (const kind of siteRecipes) {
    if (kind === 'bombard') continue
    for (const material of materialRecipes) {
      const { u, v } = siteFrames(kind, material)
      const building = painters[kind](material, race)
      const intact = race === 'demons' ? hellworks(kind, building, material) : building
      const wide = kind === 'manor' || kind === 'abbey' || kind === 'menagerie' ? 1.5 : kind === 'watchtower' || kind === 'mill' ? 1 : 1.25
      ctx.drawImage(intact, u, v)
      const damaged = paintDamage(ctx, intact, u + siteDamageX, v, [
        tile => {
          crack(tile, 60, 92, 1)
          stones(tile, 61, 126)
        },
        tile => {
          cave(tile, 76, 104, 7)
          crack(tile, 84, 96, -1)
          stones(tile, 90, 124)
        },
        tile => {
          cave(tile, 34, 72, 13)
          cave(tile, 82, 94, 6)
          crack(tile, 70, 98, 1)
        },
      ])
      const scraps = material === 'brick' ? ['#d77951', '#93546a', '#bf614c', '#663747']
        : material === 'wood' ? ['#a76847', '#d3a264', '#834944', '#734035']
          : race === 'demons' ? ['#442640', '#d23727', '#93546a', '#56384c'] : rubble[kind]
      ctx.save()
      ctx.translate(u, 0)
      paintTowerCollapse(brush, damaged, v, scraps, wide)
      ctx.restore()
    }
  }

  for (const kind of badges) {
    const { u, v } = badgeTile(kind)
    ctx.save()
    ctx.translate(u + badgeSize / 2, v + badgeSize / 2)
    emblem(brush, kind)
    ctx.restore()
  }
  brush.box(meterTile.u, meterTile.v, meterTile.width + 2, 6, ink)
  brush.box(meterTile.u + 1, meterTile.v + 1, meterTile.width, 4, '#593444')
  brush.box(meterTile.u, meterTile.v + 7, meterTile.width, 4, '#ffb347')
  brush.box(meterTile.u, meterTile.v + 7, meterTile.width, 1, light)

  for (let d = 0; d < directions; d++) {
    const angle = d * Math.PI * 2 / directions
    const dx = Math.cos(angle), dy = Math.sin(angle)
    ctx.save()
    ctx.translate(boltTiles.u + (d + .5) * boltTiles.size, boltTiles.v + boltTiles.size / 2)
    brush.line(-6 * dx - 1, -6 * dy - 1, 5 * dx - 1, 5 * dy - 1, ink, 3)
    brush.line(-6 * dx, -6 * dy, 5 * dx, 5 * dy, '#f0c993', 1)
    brush.line(-6 * dx - 1, -6 * dy - 1, -4 * dx - 1, -4 * dy - 1, '#ff3f38', 3)
    brush.box(5 * dx - 1, 5 * dy - 1, 3, 3, '#f3f7fb')
    ctx.restore()
  }

  for (let frame = 0; race === 'humans' && frame < sailTiles.frames; frame++) {
    ctx.save()
    ctx.translate(sailTiles.u + (frame + .5) * sailTiles.size, sailTiles.v + sailTiles.size / 2)
    paintSails(brush, frame)
    ctx.restore()
  }

  // Three puffs climb and thin out over the loop.
  for (let frame = 0; frame < smoke.frames; frame++) {
    ctx.save()
    ctx.translate(smoke.u + (frame + .5) * smoke.size, smoke.v + smoke.height - 5)
    for (let i = 0; i < 3; i++) {
      const age = (i + frame / smoke.frames) / 3
      ctx.globalAlpha = .75 * (1 - age)
      const x = Math.round(5 * age + 2 * Math.sin(age * 9)), y = -Math.round(28 * age)
      const r = 2 + Math.round(4 * age)
      brush.oval(x, y, r, r, '#b9adb5')
      brush.oval(x - 1, y - 1, r - 1, r - 1, '#f3ece6')
    }
    ctx.restore()
  }

  for (let frame = 0; frame < arrival.frames; frame++) {
    ctx.save()
    ctx.translate(arrival.u + (frame + .5) * arrival.size, arrival.v + 64)
    ctx.globalAlpha = 1 - frame / arrival.frames
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const x = side * (8 + 4 * i + frame * 2)
        const y = 4 - frame * (4 + i % 3)
        const h = 7 + (i * 13) % 21
        brush.box(x - 2, y - h, 5, h, '#ff5b2388')
        brush.box(x - 1, y - h, 3, h - 2, gold)
        brush.box(x, y - h, 1, h - 3, light)
        brush.box(x - 2, y - h - 4, 5, 2, light)
        brush.box(x - 1, y - h - 6, 3, 6, light)
      }
    }
    ctx.restore()
  }
}
