import { moatTimbers, shadeMoat } from './bridge-art.ts'
import { bridgePosts, paintBelt } from './belt-moat.ts'
import { settlementMoat } from '../city-moat.ts'
import { biomeFor } from '../content/biomes.ts'
import { paintGroundRelief } from './ground-relief.ts'
import { surface } from './surface.ts'
import { ash } from './inferno.ts'
import { bottomRows, contactInk, contactRuns, contactStrip } from './contact.ts'
import { castX, castY, shadowInk } from './lighting.ts'
import { fortGeometry, fortPoint, type Moat } from '../fort.ts'
import { pixels, random } from './pixels.ts'
import { projection, type Level, type View } from '../world.ts'
import { grain, paint, type Grain } from './contour.ts'
import { hillContour } from '../contour.ts'
import { liquidPainters, paintRelief } from './relief.ts'
import { groundCenter } from './landscape-layout.ts'
import { treeShadows } from './world-understory.ts'
import { paintLandscape } from './landscape.ts'
import { pathWidth, roadDistances, trailWidth, vergeWidth } from '../terrain.ts'
import { paintPlots } from './plots.ts'

const fieldPalettes = {
  meadow: {
    high: [0x97b449, 0xa2bd4b, 0xacc84f, 0xb2cf59, 0xbad560],
    grass: [0x76ae46, 0x80b64b, 0x8abc4e, 0x92c451, 0x98c956],
    earth: [0xb28249, 0xcea056, 0xdcae62, 0xe4bb70, 0xeaca7a],
    fleck: '#faffab2a',
  },
  cinders: {
    high: [0x964344, 0xa74d41, 0xb55340, 0xbb6346, 0xc6734b],
    grass: ash,
    earth: [0x9a5344, 0xb5694c, 0xd38154, 0xe3985e, 0xeaa86d],
    fleck: '#ffb47325',
  },
}

const postShadow = contactRuns(new Int32Array(5).fill(2), 1, () => true)

export function paintMoat(brush: ReturnType<typeof pixels>, view: View, moat: Moat, noise: Grain, liquid: typeof liquidPainters.water) {
  if (moat.inner) paintMoat(brush, view, moat.inner, noise, liquid)
  const { ctx, box } = brush, { cx, cy } = view
  const { center, geometry, deck } = moat
  const { outerBank, diagonal } = geometry
  const halfWidth = Math.ceil(outerBank / (diagonal ? geometry.scaleX : 1)) + 6
  const halfHeight = Math.ceil(outerBank * projection / (diagonal ? geometry.scaleY : 1)) + 6
  const x = Math.round(cx + center.x) - halfWidth, y = Math.round(cy + center.y * projection) - halfHeight
  const surface = ctx.getImageData(x, y, 2 * halfWidth, 2 * halfHeight)
  const { width, height } = surface
  const wet = new Uint8Array(width * height)
  const flip = deck.bottom - deck.top > deck.right - deck.left
  const timber = moatTimbers(flip ? deck.bottom - deck.top : deck.right - deck.left)

  // Sample the collision banks in fort space. Round off the outer lip where
  // the excavated channels meet and run the water under the bridge.
  const channels = [...moat.water, deck]
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const p = fortPoint(center, x + i - cx, (y + j - cy) / projection, geometry)
      if (!channels.some(b => p.x >= b.left && p.x < b.right && p.y >= b.top && p.y < b.bottom)) continue
      const r = diagonal ? 17 : 5
      const u = Math.max(0, Math.abs(p.x - center.x) - outerBank + r)
      const v = Math.max(0, Math.abs(p.y - center.y) - outerBank + r)
      if (u * u + v * v <= r * r) wet[j * width + i] = 1
    }
  }

  for (let j = 2; j < height - 2; j++) {
    for (let i = 2; i < width - 2; i++) {
      const k = j * width + i
      if (wet[k]) {
        let d = 1
        while (d < 14 && wet[k - d] && wet[k + d] && wet[k - width * d] && wet[k + width * d]) d++
        paint(surface, i, j, liquid(x + i, y + j, d * 1.65, wet[k - 4 * width] ? 1 : -4, noise))
      } else if (wet[k + 2] || wet[k - 2] || wet[k - 2 * width] || wet[k + 2 * width]) {
        paint(surface, i, j, wet[k + width] ? 0xb08249 : 0x644233)
      }
      const p = fortPoint(center, x + i - cx, (y + j - cy) / projection, geometry)
      const across = flip ? p.y - deck.top : p.x - deck.left
      const along = flip ? p.x - deck.left : p.y - deck.top
      const edge = Math.min(across, (flip ? deck.bottom - deck.top : deck.right - deck.left) - across)
      const end = Math.min(along, outerBank - geometry.innerBank - along)
      if (edge >= -1 && end >= -3) paint(surface, i, j, timber(across, along))
      else if (wet[k] && edge > (across < 0 ? -3 : -6) && end >= 0) shadeMoat(surface, i, j, edge)
    }
  }
  ctx.putImageData(surface, x, y)
  if (moat.belt) {
    const xs = moat.belt.outer.map(p => cx + p.x), ys = moat.belt.outer.map(p => cy + p.y * projection)
    const left = Math.floor(Math.min(...xs)) - 6, top = Math.floor(Math.min(...ys)) - 6
    const ring = ctx.getImageData(left, top, Math.ceil(Math.max(...xs)) + 6 - left, Math.ceil(Math.max(...ys)) + 6 - top)
    paintBelt(ring, moat.belt, cx - left, cy - top, 1, noise, liquid)
    ctx.putImageData(ring, left, top)
  }
  for (const p of bridgePosts(moat)) {
    const px = cx + p.x, py = cy + p.y * projection
    for (const [x, y, width, strength] of postShadow) {
      box(px - 2 + x, py + y, width, 1, strength === 2 ? contactInk : shadowInk + '60')
    }
    box(px - 2, py - 5, 5, 7, '#382734')
    box(px - 1, py - 4, 3, 5, '#ab5d2f')
    box(px - 1, py - 4, 3, 2, '#ffe597')
  }
}

function previewRoadDistance(level: Level, w: number, h: number, radius: number) {
  const points = (level.terrain?.trail ?? []).map(({ x, y }) => ({ x, y: y * projection }))
  const distance = roadDistances(points, w, h, Math.ceil(radius + vergeWidth - trailWidth))
  return (x: number, y: number) => {
    const edge = Math.min(1, Math.max(Math.abs(x) * 2 / level.width, Math.abs(y) * 2 / level.height))
    const width = radius * (.82 + .18 * edge)
    return Math.max(0, distance(x, y * projection) - width + trailWidth)
  }
}

function fieldRock(size: number) {
  const { ctx, canvas, box, oval } = pixels(16, 12)
  const x = 7, y = 6
  const depth = Math.ceil(size * projection)
  for (let j = -depth; j <= depth; j++) {
    const edge = size + 1 - Math.abs(j) / projection
    box(x + castX(size) - edge, y + castY(size) + j, 2 * edge + 1, 1, shadowInk + '60')
  }
  oval(x, y - 1, size, Math.ceil(size * 0.66), '#42534c')
  oval(x, y - 2, size - 1, Math.floor(size * 0.58), '#829285')
  box(x - size + 2, y - Math.floor(size * 0.65) - 1, size, 2, '#c2c7a6')
  box(x + size - 2, y - 2, 2, 3, '#606e67')
  contactStrip(ctx, bottomRows(canvas), 0, 0, { thickness: 1, ink: contactInk }, () => true)
  return canvas
}

export function field(level: Level, approachRadius?: number) {
  const { cx, cy } = groundCenter(level)
  const w = 2 * cx, h = 2 * cy
  const view = { cx, cy, w, h }
  const brush = pixels(w, h)
  const { canvas, ctx, box, line } = brush
  const { fort, seed } = level
  const rand = random(seed)
  const groundHeight = 2 * Math.ceil(cy / projection)
  const distance = approachRadius === undefined
    ? roadDistances(level.terrain?.trail ?? [], w, groundHeight, vergeWidth)
    : previewRoadDistance(level, w, h, approachRadius)
  const pathDistance = level.terrain?.paths?.length && roadDistances(level.terrain.paths, w, groundHeight, pathWidth + 4)
  const hill = level.terrain && hillContour(level)
  const trail = new Uint8Array(w * h).fill(255)
  const { battleArt } = biomeFor(level.biome)
  const { high, grass, earth, fleck } = fieldPalettes[battleArt.field]
  const cinderField = battleArt.field === 'cinders'
  const noise = grain(seed)
  const turf = ctx.createImageData(w, h)
  for (let y = 0; y < h; y++) {
    const hillRow = hill && y - cy >= hill.top && y - cy <= hill.bottom
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const patch = Math.sin(x / 30 + y / 16) + Math.cos(x / 19 - y / 12) + Math.cos(x / 9 + Math.cos(y / 8))
      const wx = x - cx, wy = (y - cy) / projection
      const main = distance(wx, wy)
      const footpath = pathDistance ? pathDistance(wx, wy) : 255
      trail[i] = Math.min(main, footpath + trailWidth - pathWidth)
      const raised = hillRow && wx >= hill.left && wx <= hill.right && hill.depth(wx, y - cy) >= 0
      const edge = trail[i] + patch + rand(4) - 2
      const tone = Math.max(0, Math.min(4, Math.floor(2.4 + patch * 0.58 + rand(5) * 0.12)))
      const base = (raised ? high : grass)[tone]
      const color = edge <= trailWidth ? earth[edge > 9 || main > trailWidth + 2 ? Math.min(tone, 2) : tone]
        : base
      turf.data[i * 4] = color >> 16
      turf.data[i * 4 + 1] = (color >> 8) & 255
      turf.data[i * 4 + 2] = color & 255
      turf.data[i * 4 + 3] = 255
    }
  }
  const material = cinderField ? surface.ash : surface.meadow
  paintGroundRelief(turf, 0, 0, 1, seed, noise, () => material,
    (x, y) => trail[y * w + x] > vergeWidth ? material : 0)
  ctx.putImageData(turf, 0, 0)
  for (let i = 0; i < w * h / 20; i++) {
    const x = rand(w), y = rand(h)
    box(x, y, 1 + rand(4), 1, rand(2) ? fleck : '#3149201c')
  }
  const rocks = cinderField ? [] : [2, 3, 4].map(fieldRock)
  for (let i = 0; i < w * h / 190; i++) {
    const x = rand(w), y = rand(h)
    if (trail[y * w + x] < 22) continue
    if (cinderField) {
      const r = 1 + rand(3)
      box(x - r + 1, y, r, 1, '#432534')
      box(x - r, y - 1, r, 1, rand(9) ? '#b76550' : '#ffba42')
      continue
    }
    for (let j = 0; j < 3; j++) {
      const px = x + rand(11), py = y + rand(6)
      box(px + 1, py + 1, 2, 1, shadowInk + '32')
      line(px, py, px + rand(3) - 1, py - 1 - rand(3), rand(2) ? '#619b39' : '#70aa3e', 1)
      box(px - 1, py + 1, 3, 1, '#a7d95a')
    }
    const kind = rand(36)
    if (kind === 1) ctx.drawImage(rocks[rand(3)], x - 7, y - 6)
    if (kind < 6 && kind > 1) {
      const petal = ['#fff8cd', '#ffd24a', '#ff9779', '#fbf7d8'][kind - 2]
      for (let j = 0; j < 3; j++) {
        const px = x + rand(10), py = y + rand(6)
        box(px, py + 3, 3, 1, shadowInk + '48')
        box(px, py, 1, 3, '#42833d')
        box(px - 1, py, 3, 1, petal)
        box(px, py - 1, 1, 2, petal)
      }
    }
  }
  const columns = hill ? paintRelief(brush, level, noise, hill) : []
  paintPlots(brush, view, level.terrain?.plots ?? [], level.race, random(seed ^ 0x16b92d51))
  const landscape = paintLandscape(brush, level, noise, columns, distance, treeShadows)
  if (fort) {
    const keep = level.buildings[fort.keep]
    const geometry = fortGeometry(fort)
    const { extent, diagonal } = geometry
    const scaleY = diagonal ? geometry.scaleY : 1
    const halfHeight = Math.round(extent * projection / scaleY)
    for (let row = -halfHeight; row < halfHeight; row++) {
      const half = diagonal ? Math.round((extent - Math.abs(row) * scaleY / projection) / geometry.scaleX) : extent
      box(cx + keep.x - half, cy + keep.y * projection + row, 2 * half, 1, '#7b412853')
    }
    const moat = settlementMoat(fort, keep, level.cityWall)
    if (moat) paintMoat(brush, view, moat, noise, liquidPainters[battleArt.liquid])
  }
  return { canvas, columns, ...landscape }
}
