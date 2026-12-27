import { castX, castY, shadowInk } from './lighting.ts'
import { extent, moatGeometry, type Moat } from '../fort.ts'
import { pixels, random } from './pixels.ts'
import { projection, type Level, type Point, type View } from '../world.ts'

function trails(w: number, h: number, sites: readonly Point[], entrance: Point | undefined, rand: ReturnType<typeof random>) {
  const distance = new Float32Array(w * h).fill(Infinity)
  function stamp(cx: number, cy: number, radius: number) {
    const reach = radius + 32
    for (let y = Math.max(0, Math.floor(cy - reach)); y <= cy + reach && y < h; y++) {
      const dy = (y - cy) / projection
      for (let x = Math.max(0, Math.floor(cx - reach)); x <= cx + reach && x < w; x++) {
        const dx = x - cx
        const i = y * w + x
        distance[i] = Math.min(distance[i], Math.sqrt(dx * dx + dy * dy) - radius)
      }
    }
  }
  function path(from: Point, to: Point) {
    const dx = to.x - from.x, dy = to.y - from.y
    const length = Math.hypot(dx, dy)
    const phase = rand(628) / 100
    for (let d = 0; d < length; d += 5) {
      const bend = 10 * Math.sin(d / 35 + phase)
      stamp(from.x + (dx * d - dy * bend) / length, from.y + (dy * d + dx * bend) / length, 0)
    }
  }

  for (const site of sites) stamp(site.x, site.y, 48)
  const left = sites.reduce((a, b) => a.x < b.x ? a : b)
  const right = sites.reduce((a, b) => a.x > b.x ? a : b)
  const gate = entrance ?? sites.reduce((a, b) => a.y > b.y ? a : b)
  path(left, { x: -24, y: left.y - left.x * 0.34 })
  path(right, { x: w + 24, y: right.y - (w - right.x) * 0.34 })
  if (entrance) {
    for (let y = gate.y - 30; y <= gate.y + 32; y += 4) stamp(gate.x, y, 1)
  }
  path(gate, { x: gate.x, y: h + 24 })
  for (let i = 1; i < sites.length; i++) {
    const site = sites[i]
    const length = (p: Point) => Math.hypot(site.x - p.x, site.y - p.y)
    path(site, sites.slice(0, i).reduce((a, b) => length(a) < length(b) ? a : b))
  }
  return distance
}

function paintMoat({ box }: ReturnType<typeof pixels>, { cx, cy }: View, moat: Moat, rand: ReturnType<typeof random>) {
  const row = (y: number) => Math.round(cy + y * projection)
  const channels = moat.water.map(({ left, right, top, bottom }) => ({
    x: cx + left, y: row(top), width: right - left, height: row(bottom) - row(top),
  }))
  for (const { x, y, width, height } of channels) {
    box(x - 2, y - 2, width + 4, height + 5, '#634634')
    box(x - 1, y - 1, width + 2, height + 3, '#ae763d')
  }
  for (const { x, y, width, height } of channels) box(x, y, width, height, '#174861')
  for (const { x, y, width, height } of channels) {
    if (height > width) {
      // Join the side channels across the shadows at the two bends.
      box(x + 1, y - 2, width - 2, height + 5, '#248bae')
    } else {
      box(x + 1, y + 3, width - 2, height - 4, '#248bae')
      box(x + 1, y + height - 2, width - 2, 1, '#7ce4d6')
    }
    for (let i = 0; i < width * height / 24; i++) {
      const px = x + 2 + rand(width - 10), py = y + 4 + rand(height - 7)
      box(px, py, 3 + rand(6), 1, rand(2) ? '#1e709d' : '#3ab9c5')
      if (!rand(5)) box(px + 2, py - 1, 3, 1, '#a3f6e1')
    }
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

export function field(view: View, sites: readonly Point[], level: Level, entrance: Point | undefined): HTMLCanvasElement {
  const { w, h } = view
  const brush = pixels(w, h)
  const { canvas, ctx, box, oval, line } = brush
  const { fort, seed } = level
  const rand = random(seed)
  const trail = trails(w, h, sites, entrance, rand)
  const grass = [0x76ae46, 0x80b64b, 0x8abc4e, 0x92c451, 0x98c956]
  const earth = [0xb28249, 0xcea056, 0xdcae62, 0xe4bb70, 0xeaca7a]
  const turf = ctx.createImageData(w, h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const patch = Math.sin(x / 30 + y / 16) + Math.cos(x / 19 - y / 12) + Math.cos(x / 9 + Math.cos(y / 8))
      const edge = trail[i] + patch * 1.5 + rand(5)
      const tone = Math.max(0, Math.min(4, Math.floor(2.4 + patch * 0.58 + rand(5) * 0.12)))
      const color = edge < 15 ? earth[edge > 11 ? 1 : tone] : grass[tone]
      turf.data[i * 4] = color >> 16
      turf.data[i * 4 + 1] = (color >> 8) & 255
      turf.data[i * 4 + 2] = color & 255
      turf.data[i * 4 + 3] = 255
    }
  }
  ctx.putImageData(turf, 0, 0)
  for (let i = 0; i < w * h / 20; i++) {
    const x = rand(w), y = rand(h)
    box(x, y, 1 + rand(4), 1, rand(2) ? '#faffab2a' : '#3149201c')
  }
  function rock(x: number, y: number, size: number) {
    oval(x + castX(size), y + castY(size), size + 1, Math.max(2, Math.round(size / 2)), shadowInk + '60')
    oval(x, y - 1, size, Math.ceil(size * 0.66), '#42534c')
    oval(x, y - 2, size - 1, Math.floor(size * 0.58), '#829285')
    box(x - size + 2, y - Math.floor(size * 0.65) - 1, size, 2, '#c2c7a6')
    box(x + size - 2, y - 2, 2, 3, '#606e67')
  }
  function bush(x: number, y: number, r: number) {
    oval(x + castX(r), y + castY(r), r + 2, Math.floor(r * 0.45), shadowInk + '62')
    const colors = ['#214839','#2c633c','#397e3c','#599b39','#89bb43','#b4d956']
    for (let i = 0; i < 5; i++) {
      const bx = x + (rand(r + 1) - r / 2)
      const by = y - r / 2 - rand(r / 2 + 1)
      const s = Math.floor(r * 0.63)
      oval(bx, by, s + 1, s, colors[0])
      oval(bx, by - 1, s, s - 1, colors[1])
      oval(bx - 1, by - 2, s - 1, s - 2, colors[2])
      for (let j = 0; j < r * 2; j++) {
        const px = rand(s * 2) - s
        const py = rand(s * 2) - s
        if (px * px + py * py < s * s) box(bx + px - 1, by + py - 2, 2 + rand(3), 2, colors[(py < 0 ? 3 : 1) + rand(3)])
      }
    }
  }
  for (let i = 0; i < w * h / 190; i++) {
    const x = rand(w), y = rand(h)
    if (trail[y * w + x] < 22) continue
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
  for (let y = -8; y <= h + 24; y += 10) {
    for (let x = -6; x <= w + 10; x += 13) {
      const depth = Math.min(x, w - x, y, h - y)
      const corner = Math.min(x, w - x) + Math.min(y, h - y)
      if (depth > 4 + rand(16) && corner > 48 + rand(35)) continue
      const edgeX = Math.max(0, Math.min(w - 1, x))
      const edgeY = Math.max(0, Math.min(h - 1, y))
      if (trail[edgeY * w + edgeX] < 30) continue
      if (rand(7) === 0) rock(x, y, 5 + rand(6))
      else bush(x + rand(6), y + rand(7), 6 + rand(12))
    }
  }
  if (fort) {
    const keep = sites[fort.keep]
    const halfHeight = Math.round(extent * projection)
    box(keep.x - extent, keep.y - halfHeight, 2 * extent, 2 * halfHeight, '#7b412853')
    const moat = moatGeometry(fort, level.buildings[fort.keep])
    if (moat) paintMoat(brush, view, moat, rand)
  }
  return canvas
}
