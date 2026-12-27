import { random } from '../random.ts'
import { keepOverhang, projection, radius, towerRadius, type Level, type Point } from '../world.ts'
import { resolveSettings } from './dimensions.ts'

function positions(count: number, width: number, height: number, variation: number, roll: ReturnType<typeof random>): Point[] {
  if (count === 1) return [{ x: 0, y: 0 }]
  function between(min: number, max: number): number {
    const spread = Math.floor((max - min) * variation / 2)
    return Math.round((min + max) / 2) + roll(2 * spread + 1) - spread
  }

  // Keep each pair on opposite sides of a clear central lane.
  const x = width / 2 - 100
  const y = height / 2 - 140
  const pair = (row: number) => [-1, 1].map(side => ({
    x: side * between(84, x),
    y: row === 0 ? between(-y, y) : row * between(130, y),
  }))
  if (count === 2) return pair(0)
  if (count === 4) return [...pair(-1), ...pair(1)]
  if (count !== 3) throw new RangeError(`No one-screen layout for ${count} keeps`)
  const side = roll(2) ? 1 : -1
  return [...pair(side), { x: between(-x, x), y: -side * between(130, y) }]
}

function validate({ width, height, buildings }: Level): void {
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
}

export function generateLevel(seed: number, number: number): Level {
  if (seed !== (seed >>> 0)) throw new RangeError(`Expected an unsigned 32-bit run seed, got ${seed}`)
  if (!Number.isSafeInteger(number) || number < 1) throw new RangeError(`Expected a positive level number, got ${number}`)
  const roll = random(seed ^ Math.imul(number, 0x9e3779b9) ^ Math.floor(number / 2 ** 32))
  const { count, size, variation, health } = resolveSettings(number, roll)
  const width = 480 + Math.floor(size)
  const height = 340 + Math.floor(size) + (count > 2 ? 240 : 0)
  const hits = Math.floor(health)
  const buildings = positions(count, width, height, variation, roll).map((point, i) => ({
    ...point, maxHp: Math.floor(hits / count) + (i < hits % count ? 1 : 0),
  }))
  const level = { seed, version: 1, number, width, height, buildings }
  validate(level)
  return level
}
