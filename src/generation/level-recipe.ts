import type { Biome } from '../content/biomes.ts'
import type { StrongholdSpec } from '../content/buildings.ts'
import { baseDamage } from '../content/battle-rules.ts'
import { materialAt, materialFor, type MaterialId } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import { random } from '../random.ts'
import type { Building, Level, Point } from '../world.ts'
import { keepOverhang, projection, radius } from '../world-core.ts'

export type LevelSetting = Readonly<{ race: Race, biome: Biome, bearings?: readonly Point[] }>
type Roll = ReturnType<typeof random>

export const levelVersion = 24

export function levelRoll(seed: number, number: number): Roll {
  if (seed !== (seed >>> 0)) throw new RangeError(`Expected an unsigned 32-bit run seed, got ${seed}`)
  return random(seed ^ Math.imul(number, 0x9e3779b9) ^ Math.floor(number / 2 ** 32))
}

export function choose<T>(choices: readonly [T, ...T[]], roll: Roll): T
export function choose<T>(choices: readonly T[], roll: Roll): T | undefined
export function choose<T>(choices: readonly T[], roll: Roll): T | undefined {
  return choices.length > 1 ? choices[roll(choices.length)] : choices[0]
}

export function materialHp(hits: number, material: MaterialId): number {
  const { hpScale } = materialFor(material)
  const hp = Math.round(hits * hpScale) * baseDamage
  if (!Number.isSafeInteger(hp) || hp < 1) {
    throw new RangeError(`Invalid HP ${hp} for material ${material} from ${hits} hits at scale ${hpScale}, expected a positive safe integer`)
  }
  return hp
}

// A quiet wave can omit the sandbox fort while a campaign city still has several rings.
export function wallHits(tier: number, budget: number): number {
  return 12 * Math.min(tier, 50) + Math.max(28, Math.floor(budget))
}

export function settle({ x, y, hits }: Point & { hits: number }, spec: StrongholdSpec, number: number,
  { width, height }: Pick<Level, 'width' | 'height'>, strongholds: readonly StrongholdSpec[]): Building {
  const edgeX = width / 2 - Math.abs(x)
  const edgeY = height / 2 - Math.abs(y)
  const oversized = strongholds.find(keep => {
    const clearance = keep.radius + 6 * radius
    return !(edgeX >= Math.max(clearance, 72) && edgeY >= clearance && edgeY * projection + keepOverhang >= keep.height + 16)
  })
  if (oversized) throw new RangeError(`Keep at (${x}, ${y}) lacks map clearance for building ${oversized.contentId} in ${width} × ${height}`)
  const material = materialAt(spec.materialSchedule, number)
  return { x, y, maxHp: materialHp(hits * spec.durability, material), buildingId: spec.contentId, garrison: spec.garrison, material }
}
