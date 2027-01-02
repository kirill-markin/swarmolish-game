import type { SiteRecipe } from '../content/building-art.ts'
import { materialFor, type MaterialRecipe } from '../content/materials.ts'
import { projection, siteFootprint, siteMaterial, siteSpec, type GameSnapshot, type Level, type Point, type View } from '../world.ts'
import type { Race } from '../content/races.ts'
import { chimneys } from './outposts.ts'
import { damageStage, debris, embers, towerFrames } from './damage.ts'
import { buildingProfile, frontOffset, sailProfile } from './foundations.ts'
import { damageY, debrisY, siteFrames, siteFrameWidth, siteHeight, siteSails, smoke } from './sheet.ts'
import { siteMotion } from './site-motion.ts'
import { siteShadow, type Shadow } from './shadows.ts'
import { flame, keepFrames } from './soldier.ts'
import { homeStyles } from './home-colors.ts'

export type Site = Point & {
  base: number, style: number, front: number, tower: boolean, recipe: SiteRecipe | 'keep', art: MaterialRecipe, index: number, maxHp: number, barTop: number,
  artRadius: number, explosive: boolean, shadow: Shadow,
  left: number, top: number,
}

export function projectSites(level: Level, view: View): Site[] {
  const colors = homeStyles(level)
  return [...level.buildings, ...level.towers].map((site, index) => {
    const { x, y, maxHp } = site
    const feet = view.cy + y * projection, row = Math.round(feet)
    const tower = index >= level.buildings.length
    const spec = siteSpec(level, index)
    const { height } = siteFootprint(site, spec)
    const { radius: artRadius, art: recipe } = spec
    const art = materialFor(siteMaterial(level, index)).art
    const profile = buildingProfile(level.race, recipe, art)
    const frame = standingFrame(recipe, art, 0)
    const column = Math.round(view.cx + x)
    return {
      x: column, y: row, left: column - frame.w / 2, top: row - frame.top,
      base: feet, style: -2 - profile - colors[index] / 1024, front: feet + frontOffset(profile),
      barTop: row - height - 12, maxHp, index, tower, recipe, artRadius,
      art, explosive: spec.tactic === 'explosive', shadow: siteShadow(recipe, art),
    }
  })
}

const keepSize = { w: siteFrameWidth, h: siteHeight, top: 115 }

export function standingFrame(recipe: SiteRecipe | 'keep', art: MaterialRecipe, stage: number) {
  if (recipe === 'keep') {
    const keep = keepFrames(art)
    return { ...keepSize, u: keep.u + (stage ? stage - 1 : 0) * siteFrameWidth, v: stage ? keep.damage : keep.v }
  }
  const frame = siteFrames(recipe, art)
  return { ...frame, u: frame.u + (stage ? towerFrames + stage - 1 : 0) * frame.w }
}

export function drawStandingSites(sites: readonly Site[], race: Race, hp: readonly number[], tick: number,
  draw: (index: number, x: number, y: number, u: number, v: number, w: number, h: number, depth: number, style: number) => void) {
  for (const { x, y, base, style, index, recipe, maxHp, art } of sites) {
    if (!hp[index]) continue
    const stage = damageStage(hp[index], maxHp)
    const { u, v, w, h, top } = standingFrame(recipe, art, stage)
    draw(index, x - w / 2, y - top, u, v, w, h, base, style)
    const sails = siteSails(recipe, race)
    if (sails && stage < 3) {
      const frame = Math.floor(tick / 4) % sails.frames
      draw(index, x + sails.dx - sails.size / 2, y + sails.dy - sails.size / 2, sails.u + frame * sails.size, sails.v,
        sails.size, sails.size, base, -2 - sailProfile(art))
    }
  }
}

export function collapseFrame(recipe: SiteRecipe | 'keep', art: MaterialRecipe, elapsed: number) {
  if (recipe === 'keep') {
    const { collapse } = keepFrames(art)
    return { ...keepSize, ...collapse[Math.min(collapse.length - 1, Math.floor(elapsed / 75))] }
  }
  const frame = siteFrames(recipe, art)
  const offset = Math.min(towerFrames - 1, 1 + Math.floor(elapsed / 90))
  return { ...frame, u: frame.u + offset * frame.w }
}

export function drawSiteEffects(site: Site, race: Race, now: GameSnapshot, stage: number, chippedAt: number,
  effects: boolean, reduced: boolean, draw: (x: number, y: number, u: number, v: number, w: number, h: number, base: number) => void, idleTicks = 0) {
  const { x, y, front: base, index, tower, recipe, artRadius } = site
  if (effects && !reduced && stage < 2) {
    for (const clip of siteMotion[race][recipe] ?? []) {
      if (clip.material && clip.material !== site.art) continue
      const step = Math.floor((now.tick + idleTicks) / clip.ticks + index * 3 + clip.x) % clip.frames
      draw(site.left + clip.x, site.top + clip.y, clip.u + step * clip.w, clip.v, clip.w, clip.h, base)
    }
    const frame = Math.floor((now.tick + idleTicks) / 7 + index * 2) % smoke.frames
    for (const [dx, dy] of chimneys[race][recipe] ?? []) {
      draw(x + dx - smoke.size / 2, y + dy - smoke.height + 5, smoke.u + frame * smoke.size, smoke.v, smoke.size, smoke.height, base)
    }
  }
  const age = Math.floor((now.tick - chippedAt) / 1.5)
  if (effects && age < debris.frames) {
    const side = (Math.floor(chippedAt / 10) + index) % 2 ? 1 : -1
    draw(x + side * Math.round(artRadius * (tower ? .7 : .9)) - 32, y - 57, debris.u + age * debris.size, debrisY(site.art), debris.size, debris.size, base)
  }
  if (effects && stage === 3) {
    const frame = reduced ? 0 : Math.floor((now.tick + index * 5) / 4) % embers.frames
    draw(x + (recipe === 'keep' ? -55 : 2), y - 54, embers.u + frame * embers.size, damageY, embers.size, embers.size, base)
  }
  if (now.burning[index]) {
    const frame = reduced ? 0 : Math.floor(now.tick / 3) % 4
    draw(x - 12, y - 59, flame.u + frame * flame.size, flame.v, flame.size, flame.size, base)
  }
}
