import { bombard } from '../content/bombard.ts'
import { resolveGuard } from '../content/creatures.ts'
import { enclose, extent, overlaps, span, type Fort } from '../fort.ts'
import { random } from '../random.ts'
import { keepOverhang, projection, radius, towerRadius, type GuardHome, type Level, type Point } from '../world.ts'
import { resolveSettings } from './dimensions.ts'

type Roll = ReturnType<typeof random>

function offsets(variation: number, roll: Roll) {
  return (min: number, max: number) => {
    const spread = Math.floor((max - min) * variation / 2)
    return Math.round((min + max) / 2) + roll(2 * spread + 1) - spread
  }
}

function positions(count: number, width: number, height: number, variation: number, roll: Roll, margin: number, lane: number): Point[] {
  if (count === 1) return [{ x: 0, y: 0 }]
  const between = offsets(variation, roll)
  // Reserve two front flanks per keep and a clear central lane.
  const x = width / 2 - margin
  const y = Math.floor(height / 2) - margin - 32
  const pair = (row: number) => [-1, 1].map(side => ({
    x: side * between(lane, x),
    y: row === 0 ? between(-y, y) : row * between(138, y),
  }))
  if (count === 2) return pair(0)
  if (count === 4) return [...pair(-1), ...pair(1)]
  if (count !== 3) throw new RangeError(`No one-screen layout for ${count} keeps`)
  const side = roll(2) ? 1 : -1
  return [...pair(side), { x: between(-x, x), y: -side * between(138, y) }]
}

function posts(buildings: readonly Point[], fort: Fort | undefined, settings: ReturnType<typeof resolveSettings>, roll: Roll): GuardHome[] {
  const { guardCount, guardHp, damage, strikeRadius, guardVariation } = settings
  if (!guardCount) return []
  const creature = resolveGuard(Math.floor(guardHp), Math.floor(damage), Math.floor(strikeRadius))
  const between = offsets(guardVariation, roll)
  const start = fort?.keep ?? roll(buildings.length)
  const sides = buildings.map(() => roll(2) ? 1 : -1)
  return Array.from({ length: guardCount }, (_, i) => {
    const index = (start + i) % buildings.length
    const { x, y } = buildings[index]
    if (fort && index === fort.keep) {
      const flank = Math.sign(fort.gate.x - x) * (i === 0 ? 1 : -1)
      return { x: x + flank * 64, y: fort.gate.y + 26, creature }
    }
    const side = i < buildings.length ? sides[index] : -sides[index]
    return { x: x + side * between(46, 64), y: y + between(70, 90), creature }
  })
}

function validate({ width, height, buildings, towers, guards, fort }: Level): void {
  if (!(width > 0 && width <= 680 && height > 0 && height <= 780 && buildings.length >= 1 && buildings.length <= 4)) {
    throw new RangeError(`Invalid one-screen layout: ${width} × ${height} with ${buildings.length} keeps`)
  }
  const clearance = towerRadius + 6 * radius
  for (const [i, { x, y, maxHp }] of buildings.entries()) {
    if (!Number.isSafeInteger(maxHp) || maxHp < 1) throw new RangeError(`Keep ${i} has invalid HP: ${maxHp}`)
    const edgeX = width / 2 - Math.abs(x)
    const edgeY = height / 2 - Math.abs(y)
    if (!(edgeX >= Math.max(clearance, 72) && edgeY >= clearance && edgeY * projection + keepOverhang >= 115 + 16)) {
      throw new RangeError(`Keep ${i} at (${x}, ${y}) lacks map clearance`)
    }
    for (let j = 0; j < i; j++) {
      const dx = Math.abs(buildings[j].x - x)
      const dy = Math.abs(buildings[j].y - y)
      if (Math.hypot(dx, dy) < 2 * clearance || (dx < 144 && dy * projection < 152 + 16)) {
        throw new RangeError(`Keeps ${i} and ${j} overlap`)
      }
    }
  }
  for (const [i, t] of towers.entries()) {
    const space = bombard.radius + 6 * radius
    if (width / 2 - Math.abs(t.x) < space || height / 2 - Math.abs(t.y) < 80
      || buildings.some(b => Math.hypot(b.x - t.x, b.y - t.y) < towerRadius + space)
      || guards.some(g => Math.hypot(g.x - t.x, g.y - t.y) < g.creature.body.radius + space)
      || towers.slice(0, i).some(other => Math.hypot(other.x - t.x, other.y - t.y) < 2 * space)
      || fort?.walls.some(w => overlaps(w, t.x, t.y, space))) {
      throw new RangeError(`Tower ${i} lacks attack space`)
    }
  }
  if (fort) {
    const center = buildings[fort.keep]
    const margin = extent + span
    if (width / 2 - Math.abs(center.x) < margin || height / 2 - Math.abs(center.y) < margin
      || fort.walls.some(w => overlaps(w, fort.gate.x, fort.gate.y, radius))) {
      throw new RangeError('Fort requires a clear gate and drawing space on every side')
    }
  }
  for (const [i, { x, y, creature }] of guards.entries()) {
    if (fort?.walls.some(w => overlaps(w, x, y, creature.body.radius))) {
      throw new RangeError(`Guard ${i} overlaps a wall`)
    }
    const space = creature.body.radius + 6 * radius
    const edgeX = width / 2 - Math.abs(x)
    const edgeY = height / 2 - Math.abs(y)
    if (!(edgeX >= space && edgeY >= space && edgeY * projection + keepOverhang >= creature.appearance.height + 16)) {
      throw new RangeError(`Guard ${i} at (${x}, ${y}) lacks map clearance`)
    }
    for (const b of buildings) {
      if (Math.hypot(b.x - x, b.y - y) < towerRadius + space) throw new RangeError(`Guard ${i} crowds a keep`)
    }
    for (let j = 0; j < i; j++) {
      const other = guards[j]
      if (Math.hypot(other.x - x, other.y - y) < other.creature.body.radius + space) {
        throw new RangeError(`Guards ${i} and ${j} lack surrounding space`)
      }
    }
  }
}

export function generateLevel(seed: number, number: number): Level {
  if (seed !== (seed >>> 0)) throw new RangeError(`Expected an unsigned 32-bit run seed, got ${seed}`)
  if (!Number.isSafeInteger(number) || number < 1) throw new RangeError(`Expected a positive level number, got ${number}`)
  const roll = random(seed ^ Math.imul(number, 0x9e3779b9) ^ Math.floor(number / 2 ** 32))
  const settings = resolveSettings(number, roll)
  const { count, size, variation, health, wallHp, towerCount } = settings
  const margin = wallHp ? 140 : 120
  const lane = towerCount ? 154 : margin - 20
  const width = Math.max(2 * (margin + lane), 480 + Math.floor(size))
  const height = Math.max(wallHp ? 384 : 340, 340 + Math.floor(size)) + (count > 2 ? 240 : 0)
  const buildings = positions(count, width, height, variation, roll, margin, lane).map(point => ({
    ...point, maxHp: Math.floor(health),
  }))
  const keep = wallHp ? roll(count) : 0
  const fort = wallHp ? enclose(buildings[keep], keep, roll(2) ? span : -span, Math.floor(wallHp)) : undefined
  const guards = posts(buildings, fort, settings, roll)
  // Each tower covers the approach between a pair of keeps, outside either courtyard.
  const towers = Array.from({ length: towerCount }, (_, i) => {
    const left = buildings[2 * i], right = buildings[2 * i + 1]
    const x = Math.round((left.x + right.x) / 2)
    const y = Math.round((left.y + right.y) / 2) + roll(61)
    return { x, y, maxHp: bombard.maxHp }
  })
  const level = { seed, version: 4, number, width, height, buildings, towers, guards, ...(fort && { fort }) }
  validate(level)
  return level
}
