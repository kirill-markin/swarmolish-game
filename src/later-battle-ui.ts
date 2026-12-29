import { biomeFor } from './content/biomes.ts'
import { grounds } from './content/ground.ts'
import { moatGeometry, overlapsWater, protectedGround } from './fort.ts'
import { defenderUnit } from './content/creatures.ts'
import { objectives } from './battle-counts.ts'
import { battleHint } from './guidance.ts'
import type { armyFor } from './progression.ts'
import { badgeSize, badgeTile } from './rendering/sheet.ts'
import { siteFootprint, siteSpec, stepMs, type GameSnapshot, type Level, type Point } from './world.ts'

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

export function trainingBucket(ticks: number | undefined): number | undefined {
  return ticks !== undefined && ticks > 0 ? Math.ceil(ticks * (stepMs / 1000)) : ticks
}

export function previewDefenses(level: Level, current: GameSnapshot | undefined, x: number, y: number, size: number) {
  const touches = (point: Point, targetRadius: number) => (point.x - x) ** 2 + (point.y - y) ** 2 < (targetRadius + size) ** 2
  const siteIndex = [...level.buildings, ...level.towers].findIndex((p, i) => current?.hp[i] !== 0 && touches(p, siteFootprint(p, siteSpec(level, i)).radius))
  if (siteIndex >= 0) {
    const building = siteSpec(level, siteIndex).name
    const protectedSite = level.fort?.keep === siteIndex
    const reserve = siteIndex < level.buildings.length ? -1 : level.guards.findIndex(home => home.reserveFor === siteIndex - level.buildings.length)
    if (reserve < 0) return building + (protectedSite ? ' · Draw outside' : ' · Draw nearby')
    const name = defenderUnit(level.guards[reserve].creature, level.race).name
    const bucket = trainingBucket(current?.training[reserve])
    const state = bucket === undefined ? 'training' : bucket === -1 ? 'exit blocked'
      : bucket === 0 ? 'deployed' : `${bucket}s left`
    return { action: `${building} · ${name} · ${state}`, reserve }
  }
  if (current) {
    const index = current.guards.findIndex((guard, i) => guard.hp && !guard.airborne && touches(guard, level.guards[i].creature.body.radius))
    if (index >= 0) return defenderUnit(level.guards[index].creature, level.race).name + ' · Draw nearby'
  }
  const { fort } = level
  if (fort) {
    const moat = moatGeometry(fort, level.buildings[fort.keep])
    if (moat && overlapsWater(moat, x, y, size)) {
      return grounds[biomeFor(level.biome).landscape.liquid].brushHint ?? 'Draw on open ground'
    }
    if (current?.hp[fort.keep] !== 0 && protectedGround(level, x, y, size)) return 'Draw outside'
  }
  return ''
}
