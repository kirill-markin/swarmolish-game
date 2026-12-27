import { resolveGuard } from '../content/creatures.ts'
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

function positions(count: number, width: number, height: number, variation: number, roll: Roll): Point[] {
  if (count === 1) return [{ x: 0, y: 0 }]
  const between = offsets(variation, roll)
  // Reserve two front flanks per keep and a clear central lane.
  const x = width / 2 - 120
  const y = height / 2 - 150
  const pair = (row: number) => [-1, 1].map(side => ({
    x: side * between(100, x),
    y: row === 0 ? between(-y, y) : row * between(138, y),
  }))
  if (count === 2) return pair(0)
  if (count === 4) return [...pair(-1), ...pair(1)]
  if (count !== 3) throw new RangeError(`No one-screen layout for ${count} keeps`)
  const side = roll(2) ? 1 : -1
  return [...pair(side), { x: between(-x, x), y: -side * between(138, y) }]
}

function posts(buildings: readonly Point[], settings: ReturnType<typeof resolveSettings>, roll: Roll): GuardHome[] {
  const { guardCount, guardHp, damage, strikeRadius, guardVariation } = settings
  if (!guardCount) return []
  const creature = resolveGuard(Math.floor(guardHp), Math.floor(damage), Math.floor(strikeRadius))
  const between = offsets(guardVariation, roll)
  const start = roll(buildings.length)
  const sides = buildings.map(() => roll(2) ? 1 : -1)
  return Array.from({ length: guardCount }, (_, i) => {
    const index = (start + i) % buildings.length
    const { x, y } = buildings[index]
    const side = i < buildings.length ? sides[index] : -sides[index]
    return { x: x + side * between(46, 64), y: y + between(70, 90), creature }
  })
}

function validate({ width, height, buildings, guards }: Level): void {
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
  for (const [i, { x, y, creature }] of guards.entries()) {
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
  const { count, size, variation, health } = settings
  const width = 480 + Math.floor(size)
  const height = 340 + Math.floor(size) + (count > 2 ? 240 : 0)
  const buildings = positions(count, width, height, variation, roll).map(point => ({
    ...point, maxHp: Math.floor(health),
  }))
  const guards = posts(buildings, settings, roll)
  const level = { seed, version: 2, number, width, height, buildings, guards }
  validate(level)
  return level
}
