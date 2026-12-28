import { outerBank } from '../fort.ts'
import type { random } from '../random.ts'
import { cellAt, center, routes, tile, walkable, type Ground, type Terrain } from '../terrain.ts'
import { hillContour, lip } from '../contour.ts'
import { projection, type Level, type Point } from '../world.ts'

type Roll = ReturnType<typeof random>

function roads(level: Level, roll: Roll): Point[] {
  const { width, height, buildings, towers, fort } = level
  const trail: Point[] = []
  function connect(a: Point, b: Point) {
    const dx = b.x - a.x, dy = b.y - a.y
    const length = Math.hypot(dx, dy)
    const phase = roll(628) / 100
    for (let d = 0; d < length; d += 4) {
      const t = d / length
      const bend = 14 * Math.sin(d / 48 + phase) * Math.sin(t * Math.PI) / length
      trail.push({ x: a.x + dx * t - dy * bend, y: a.y + dy * t + dx * bend })
    }
  }
  const sites = [...buildings, ...towers]
  const left = buildings.reduce((a, b) => a.x < b.x ? a : b)
  const right = buildings.reduce((a, b) => a.x > b.x ? a : b)
  for (const sign of [-1, 1]) {
    const bend = { x: sign * (width / 2 - 180), y: roll(61) - 30 }
    connect(sign < 0 ? left : right, bend)
    connect(bend, { x: sign * width / 2, y: roll(81) - 40 })
  }
  for (let i = 1; i < sites.length; i++) {
    const site = sites[i]
    const distance = (p: Point) => Math.hypot(site.x - p.x, site.y - p.y)
    connect(site, sites.slice(0, i).reduce((a, b) => distance(a) < distance(b) ? a : b))
  }
  const exit = fort?.gate ?? sites.reduce((a, b) => a.y > b.y ? a : b)
  if (fort) connect(buildings[fort.keep], exit)
  connect(exit, { x: exit.x + roll(81) - 40, y: height / 2 })
  return trail
}

export function landscape(level: Level, roll: Roll): Terrain {
  const { width, height, buildings, towers, guards, fort } = level
  const cols = width / tile, rows = height / tile
  const cells = new Array<Ground>(cols * rows).fill('grass')
  const trail = roads(level, roll)
  const reserved = new Set<number>()
  function reserve(x: number, y: number) {
    const i = cellAt(level, x, y)
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) reserved.add(i + k * cols + j)
  }

  for (const { x, y } of trail) reserve(x, y)

  const keep = fort && buildings[fort.keep]
  const posts = [...buildings, ...towers, ...guards]
  const open = cells.map((_, i) => {
    const { x, y } = center(level, i)
    if (keep && Math.max(Math.abs(x - keep.x), Math.abs(y - keep.y)) <= outerBank + 38) return false
    return !posts.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < 100 ** 2)
  })

  // Each quarter has a distinct landmark, with a clear approach from the central lane.
  const landmarks = ['high', 'water', 'mountain', 'ravine'] as const
  const remaining = [...landmarks]
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const kind = remaining.splice(roll(remaining.length), 1)[0]
      const cx = sx * (width / 2 - 106 - roll(52))
      const cy = sy * (height / 2 - 108 - roll(30))
      const rx = 74 + roll(28), ry = 58 + roll(25)
      const phase = roll(628) / 100
      for (let i = 0; i < cells.length; i++) {
        if (!open[i] || reserved.has(i)) continue
        const p = center(level, i)
        const x = p.x - cx, y = p.y - cy
        if (Math.abs(x) > 145 || Math.abs(y) > 116) continue
        const bend = Math.sin(x / 32 + phase) * 17 + Math.cos(x / 13) * 5
        const distance = (x / rx) ** 2 + ((y - bend) / ry) ** 2 + 0.1 * Math.sin(y / 11 + phase)
        if (kind === 'water' && level.biome === 'inferno') {
          // A narrow lava flow follows the fold, widening into pools at the bends.
          const channel = (x / 126) ** 2 + ((y - bend * 1.8) / (ry * .68)) ** 2
          if (channel + .3 * Math.cos(x / 14 + phase) < 1) cells[i] = kind
        } else if (kind === 'ravine') {
          if ((x / 122) ** 2 + ((y - bend * 1.65) / 21) ** 2 < 1) cells[i] = kind
        } else if (kind === 'high') {
          if (distance > 1.25) continue
          cells[i] = distance < 0.62 ? 'high' : 'cliff'
        } else if (distance < (kind === 'water' ? 1 : 0.72)) cells[i] = kind
      }
      if (kind === 'high') {
        // Rim every drop, including where a road or protected site clipped the contour.
        for (let i = 0; i < cells.length; i++) {
          if (cells[i] !== 'high') continue
          if ([1, -1, cols, -cols].some(d => cells[i + d] === 'grass')) cells[i] = 'cliff'
        }
        for (let i = 0; i < cells.length; i++) {
          const { x, y } = center(level, i)
          if (Math.abs(x - cx) < 25 && (y - cy) * sy <= 0 && cells[i] === 'cliff') cells[i] = 'slope'
        }
        const lane = trail.reduce((a, b) => Math.abs(b.x - cx) < Math.abs(a.x - cx) ? b : a)
        for (let y = cy; (y - lane.y) * sy > 0; y -= 4 * sy) {
          trail.push({ x: cx, y })
          reserve(cx, y)
        }
      }
    }
  }
  for (let n = 0; n < cells.length / 125; n++) {
    const col = 2 + roll(cols - 4), row = 2 + roll(rows - 4)
    for (let k = 0; k < 13; k++) {
      const i = (row + roll(5) - 2) * cols + col + roll(5) - 2
      if (open[i] && !reserved.has(i) && cells[i] === 'grass') cells[i] = 'tree'
    }
  }
  const hill = hillContour({ ...level, terrain: { cells, trail } })
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== 'cliff') continue
    const { x, y } = center(level, i)
    const row = y * projection
    if (hill.depth(x, row) > hill.faceWidth(x, row) - lip) cells[i] = 'high'
  }
  const first = buildings[0]
  const next = routes(cols, cells, cellAt(level, first.x, first.y))
  for (let i = 0; i < cells.length; i++) {
    if (next[i] < 0 && walkable(cells[i])) cells[i] = 'tree'
  }
  for (const { x, y } of posts) {
    if (next[cellAt(level, x, y)] < 0) throw new RangeError(`Unreachable site at (${x}, ${y})`)
  }
  return { cells, trail }
}
