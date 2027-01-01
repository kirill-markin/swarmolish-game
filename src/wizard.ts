import type { Point } from './world.ts'
import type { Ability } from './progression.ts'

export const wizardStart: Point = { x: -234, y: -246 }
export const compactWizardStart: Point = { x: -102, y: -234 }
export const wizardGroveVersion = 27
export const oldWizardStart: Point = { x: -234, y: -198 }

export function openingWizard(width: number, height: number, version: number): Point {
  const compact = width < 560 || height < 510 || height > width
  if (version < wizardGroveVersion) return version >= 25 && !compact ? oldWizardStart : { x: -102, y: -90 }
  return compact ? compactWizardStart : wizardStart
}

export const wizardMaxHp = 80
export const wizardRecoveryHp = 5
export const wizardHealthLimit = wizardMaxHp * 2
export const wizardRadius = 768
export const wizardTargetRadius = 72
export const soulHarvestKills = 20
export const bloodSacrificeLosses = 30

export function wizardHealth(abilities: ReadonlySet<Ability> | undefined): number {
  return abilities?.has('vitality') ? wizardHealthLimit : wizardMaxHp
}

export function magicRange(abilities: ReadonlySet<Ability> | undefined): number {
  if (abilities?.has('magicalPresenceII')) return wizardRadius * 4
  return abilities?.has('magicalPresence') ? wizardRadius * 2 : wizardRadius
}

export function inWizardRange(wizard: Point, point: Point, abilities?: ReadonlySet<Ability>): boolean {
  return (point.x - wizard.x) ** 2 + (point.y - wizard.y) ** 2 <= magicRange(abilities) ** 2
}
