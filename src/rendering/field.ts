import { biomeFor } from '../content/biomes.ts'
import { ash, fissure } from './inferno.ts'
import { castX, castY, shadowInk } from './lighting.ts'
import { fortGeometry, moatGeometry, type Moat } from '../fort.ts'
import { pixels, random } from './pixels.ts'
import { projection, type Level, type View } from '../world.ts'
import { grain, paint, type Grain } from './contour.ts'
import { hillContour } from '../contour.ts'
import { liquidPainters, paintRelief } from './relief.ts'
import { groundCenter } from './landscape-layout.ts'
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

export function paintMoat({ box, ctx }: ReturnType<typeof pixels>, { cx, cy }: View, moat: Moat, rand: ReturnType<typeof random>, noise: Grain, liquid: typeof liquidPainters.water) {
  const row = (y: number) => Math.round(cy + y * projection)
  const channels = moat.water.map(({ left, right, top, bottom }) => ({
    x: cx + left, y: row(top), width: right - left, height: row(bottom) - row(top),
  }))
  for (const { x, y, width, height } of channels) {
    box(x - 2, y - 2, width + 4, height + 5, '#634634')
    box(x - 1, y - 1, width + 2, height + 3, '#ae763d')
  }
  const wet = (px: number, py: number) => channels.some(({ x, y, width, height }) =>
    px >= x && px < x + width && py >= y && py < y + height)
  for (const { x, y, width, height } of channels) {
    const surface = ctx.createImageData(width, height)
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const px = x + i, py = y + j
        let d = 1
        while (d < 14 && wet(px + d, py) && wet(px - d, py) && wet(px, py - d) && wet(px, py + d)) d++
        paint(surface, i, j, liquid(px, py, d * 1.65, wet(px, py - 4) ? 1 : -4, noise))
      }
    }
    ctx.putImageData(surface, x, y)
  }

  const { left, right, top, bottom } = moat.bridge
  const x = cx + left, y = row(top) - 2, w = right - left, h = row(bottom) + 2 - y
  box(x - 2 + castX(10), y + castY(10), w + 4, h + 2, shadowInk + '60')
  box(x - 2, y, w + 4, h + 2, '#382734')
  for (let dy = 0; dy < h; dy += 4) {
    box(x, y + dy, w, 3, rand(2) ? '#bc7039' : '#a95b30')
    box(x, y + dy, w, 1, '#f8bf60')
    box(x + 5 + rand(16), y + dy + 1, 6, 1, '#8e442e')
  }
  for (const edge of [x, x + w - 3]) {
    box(edge, y, 3, h, '#6c3928')
    box(edge, y, 1, h, '#ffaa48')
    for (const end of [y, y + h - 4]) {
      box(edge - 1, end - 1, 5, 6, '#382734')
      box(edge, end, 3, 3, '#e99a46')
      box(edge, end, 2, 1, '#ffe597')
    }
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

export function field(level: Level, approachRadius?: number) {
  const { cx, cy } = groundCenter(level)
  const w = 2 * cx, h = 2 * cy
  const view = { cx, cy, w, h }
  const brush = pixels(w, h)
  const { canvas, ctx, box, oval, line } = brush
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
      const surface = (raised ? high : grass)[tone]
      const color = edge <= trailWidth ? earth[edge > 9 || main > trailWidth + 2 ? Math.min(tone, 2) : tone]
        : cinderField ? fissure(x, y, noise, surface) : surface
      turf.data[i * 4] = color >> 16
      turf.data[i * 4 + 1] = (color >> 8) & 255
      turf.data[i * 4 + 2] = color & 255
      turf.data[i * 4 + 3] = 255
    }
  }
  ctx.putImageData(turf, 0, 0)
  for (let i = 0; i < w * h / 20; i++) {
    const x = rand(w), y = rand(h)
    box(x, y, 1 + rand(4), 1, rand(2) ? fleck : '#3149201c')
  }
  function rock(x: number, y: number, size: number) {
    oval(x + castX(size), y + castY(size), size + 1, Math.max(2, Math.round(size / 2)), shadowInk + '60')
    oval(x, y - 1, size, Math.ceil(size * 0.66), '#42534c')
    oval(x, y - 2, size - 1, Math.floor(size * 0.58), '#829285')
    box(x - size + 2, y - Math.floor(size * 0.65) - 1, size, 2, '#c2c7a6')
    box(x + size - 2, y - 2, 2, 3, '#606e67')
  }
  for (let i = 0; i < w * h / 190; i++) {
    const x = rand(w), y = rand(h)
    if (trail[y * w + x] < 22) continue
    if (cinderField) {
      const r = 1 + rand(3)
      oval(x, y, r, 1, '#432534')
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
    if (kind === 1) rock(x, y, rand(3) + 2)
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
  const landscape = paintLandscape(brush, level, noise, columns, distance)
  if (fort) {
    const keep = level.buildings[fort.keep]
    const { extent } = fortGeometry(fort)
    const halfHeight = Math.round(extent * projection)
    box(cx + keep.x - extent, cy + keep.y * projection - halfHeight, 2 * extent, 2 * halfHeight, '#7b412853')
    const moat = moatGeometry(fort, keep)
    if (moat) paintMoat(brush, view, moat, rand, noise, liquidPainters[battleArt.liquid])
  }
  return { canvas, columns, ...landscape }
}
