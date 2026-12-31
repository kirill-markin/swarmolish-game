import { settlementMoat } from './city-moat.ts'
import type { DefensePreview } from './input/brush.ts'
import { biomeFor } from './content/biomes.ts'
import { grounds } from './content/ground.ts'
import { protectedBrush } from './simulation/enclosures.ts'
import { overlapsWater } from './fort.ts'
import { defenderUnit } from './content/creatures.ts'
import { deployed, objectives } from './battle-counts.ts'
import { battleHint } from './guidance.ts'
import type { armyFor } from './progression.ts'
import { badgeSize, badgeTile } from './rendering/sheet.ts'
import { siteFootprint, siteSpec, stepMs, type GameSnapshot, type Level, type Point } from './world.ts'

export { spellDetails, spellStatus } from './input/spells.ts'
export { createDefenses } from './rendering/defenses.ts'
export { drawLabels } from './rendering/combat-labels.ts'
export { projectSites, standingFrame, collapseFrame, drawSiteEffects } from './rendering/site-art.ts'
export { drawHealth, drawSupport } from './rendering/support.ts'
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

function trainingBucket(frame: GameSnapshot | undefined, reserve: number): number | undefined {
  const ticks = frame?.training[reserve]
  if (!ticks) return
  return ticks > 0 ? Math.ceil(ticks * (stepMs / 1000)) : ticks
}

export function hoverChanged(current: GameSnapshot, previous: GameSnapshot | undefined, { district, reserve }: DefensePreview) {
  if (district !== undefined) {
    const next = current.neighbors?.find(d => d.id === district)?.frame
    const prior = previous?.neighbors?.find(d => d.id === district)?.frame
    if (!next || !prior) return next !== prior || current.district === district
    if (next.guards.length !== prior.guards.length || next.hp.some((life, i) => !life && prior.hp[i]) || next.guards.some((g, i) => {
      const before = prior.guards[i]
      return Boolean(g.hp) !== Boolean(before?.hp) || (g.hp && (g.x !== before?.x || g.y !== before?.y || !!g.airborne !== !!before?.airborne))
    })) return true
    current = next
    previous = prior
  }
  return current.wallRevision !== previous?.wallRevision
    || (reserve !== undefined && (trainingBucket(current, reserve) !== trainingBucket(previous, reserve)
      || deployed(current, reserve) !== deployed(previous, reserve)))
}

export function previewDefenses(level: Level, current: GameSnapshot | undefined, x: number, y: number, size: number) {
  const touches = (point: Point, targetRadius: number) => (point.x - x) ** 2 + (point.y - y) ** 2 < (targetRadius + size) ** 2
  const siteIndex = [...level.buildings, ...level.towers].findIndex((p, i) => current?.hp[i] !== 0 && touches(p, siteFootprint(p, siteSpec(level, i)).radius))
  if (siteIndex >= 0) {
    const building = siteSpec(level, siteIndex).name
    const protectedSite = protectedBrush(level, current, x, y, size)
    const reserve = siteIndex < level.buildings.length ? -1 : level.guards.findIndex(home => home.reserveFor === siteIndex - level.buildings.length)
    if (reserve < 0) {
      const action = building + (protectedSite ? ' · Draw outside' : ' · Draw nearby')
      return { action, site: siteIndex }
    }
    const name = defenderUnit(level.guards[reserve].creature, level.race).name
    const bucket = trainingBucket(current, reserve)
    const count = deployed(current, reserve)
    const state = bucket === undefined ? 'idle' : bucket === -1 ? 'exit blocked'
      : bucket === -2 ? 'at capacity' : `${bucket}s left`
    return { action: `${building} · ${name} · ${state}` + (count ? ` · ${count} deployed` : ''), reserve, site: siteIndex }
  }
  if (current) {
    const index = current.guards.findIndex((guard, i) => guard.hp && !guard.airborne && touches(guard, level.guards[guard.template ?? i].creature.body.radius))
    if (index >= 0) return defenderUnit(level.guards[current.guards[index].template ?? index].creature, level.race).name + ' · Draw nearby'
  }
  const { fort } = level
  if (fort) {
    const moat = settlementMoat(fort, level.buildings[fort.keep], level.cityWall)
    if (moat && overlapsWater(moat, x, y, size)) {
      return grounds[biomeFor(level.biome).landscape.liquid].brushHint ?? 'Draw on open ground'
    }
  }
  if (fort || level.cityWall) return { action: protectedBrush(level, current, x, y, size) ? 'Draw outside' : '' }
  return ''
}
