import { objectives } from './battle-counts.ts'
import { battleHint } from './guidance.ts'
import type { armyFor } from './progression.ts'
import { badgeSize, badgeTile } from './rendering/sheet.ts'
import type { GameSnapshot, Level } from './world.ts'

export { spellDetails, spellStatus } from './input/spells.ts'
export { supportAdviceChanged } from './guidance.ts'

export function showTacticalHint(level: Level, frame: GameSnapshot | undefined, army: ReturnType<typeof armyFor>,
  scenery: ImageBitmap, signal: HTMLCanvasElement) {
  const tip = battleHint(level, frame, army, objectives(level, frame))
  if (tip?.kind) {
    const { u, v } = badgeTile(tip.kind)
    const ctx = signal.getContext('2d')!
    ctx.clearRect(0, 0, badgeSize, badgeSize)
    ctx.drawImage(scenery, u, v, badgeSize, badgeSize, 0, 0, badgeSize, badgeSize)
  }
  return tip
}
