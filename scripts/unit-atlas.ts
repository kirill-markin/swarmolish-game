import type { UnitCatalog, UnitArt } from '../src/content/units.ts'
import { deathFrames } from '../src/rendering/effects.ts'
import { fallenGuard, paintGuards } from '../src/rendering/guard.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { directions, troopFrames } from '../src/rendering/troop.ts'
import { isArmoredArt, unitPageWidth, unitPageHeight, unitDeath, unitParts } from '../src/rendering/unit-sheet.ts'
import { figureColumn } from '../src/rendering/portrait-size.ts'
import { model } from './model.ts'
import { paintPose } from './troops.ts'

const height: Record<Exclude<UnitArt, 'guard0' | 'guard1' | 'guard2'>, number> = {
  worker: 19, infantry: 23, archer: 23, infantryVeteran: 29, infantryElite: 34,
  archerVeteran: 29, archerElite: 31, medic: 28, engineer: 29, fast: 38, flier: 29,
  veteranGuard: 58, eliteGuard: 63, legendary: 73,
}
const tiers = { guard0: 0, guard1: 1, guard2: 2 } as const

export async function unitAtlas({ race, order }: UnitCatalog, save: (name: string, page: OffscreenCanvas) => Promise<void>) {
  const brush = pixels(unitPageWidth, unitPageHeight)
  const { canvas, ctx } = brush
  const figures = pixels(15 * 112, 112)
  const recipes = new Set(order.map(({ art }) => art))
  paintGuards(brush, directions, race)
  for (const art of recipes) {
    const { u, v, width, height: h, feet } = unitParts(art, 0, 0)[0]
    const x = figureColumn[art] * 112
    if (isArmoredArt(art)) {
      for (const part of unitParts(art, 2, 0)) if (part) figures.ctx.drawImage(canvas, part.u, part.v, part.width, part.height,
        x + 56 - part.left, 91 - part.feet, part.width, part.height)
      continue
    }
    const scale = width <= 56 ? 4 : 2
    const detail = pixels(width * directions * scale, h * troopFrames * scale)
    const high = detail.ctx.createImageData(detail.canvas.width, detail.canvas.height)
    const normal = ctx.createImageData(width * directions, h * troopFrames)
    const rig = model(width * scale, h * scale, scale)
    const body = art === 'legendary' ? 54 : race === 'humans' && (art === 'fast' || art === 'veteranGuard') ? 45 : 32
    for (let d = 0; d < directions; d++) {
      for (let frame = 0; frame < troopFrames; frame++) {
        rig.start(d * Math.PI * 2 / directions, feet, 1 / scale)
        paintPose(rig, race, art, frame)
      }
    }
    const ratio = Math.min(height[art] / body, rig.fitScale() / scale)
    for (let d = 0; d < directions; d++) {
      for (let frame = 0; frame < troopFrames; frame++) {
        rig.start(d * Math.PI * 2 / directions, feet, ratio)
        paintPose(rig, race, art, frame)
        rig.print(high, d * width * scale, frame * h * scale, 1)
        rig.print(normal, d * width, frame * h, scale)
      }
    }
    ctx.putImageData(normal, u, v)
    detail.ctx.putImageData(high, 0, 0)
    const factor = Math.min(110 / width, 96 / feet, 88 / height[art])
    const crop = Math.min(h, feet + Math.floor(13 / factor))
    figures.ctx.drawImage(detail.canvas, 3 * width * scale, 0, width * scale, crop * scale,
      x + 56 - width * factor / 2, 98 - feet * factor, width * factor, crop * factor)
    await save(race + '-' + art + '-close', detail.canvas)
  }
  await save(race + '-figures', figures.canvas)
  const copy = pixels(116, 114)
  for (const art of recipes) {
    for (let frame = 0; frame < deathFrames; frame++) {
      const { u, v, width, height, left, feet } = unitDeath(art, frame)
      ctx.save()
      ctx.beginPath()
      ctx.rect(u, v, width, height)
      ctx.clip()
      ctx.globalAlpha = Math.min(1, (deathFrames - frame) / 3)
      if (isArmoredArt(art)) {
        ctx.translate(u + left, v + feet)
        fallenGuard(brush, frame, race, tiers[art])
      } else {
        const source = unitParts(art, frame < 2 ? 2 : 3, frame < 2 ? 6 : 0)[0]
        const rise = [1, .84, .60, .34, .27, .23][frame]
        const fall = [0, 1, 2, 4, 5, 5][frame]
        // Shear the collapsing body toward the floor while its feet stay planted.
        ctx.translate(u + left, v + feet)
        ctx.transform(1, 0, -fall / 14, rise, 0, 0)
        copy.ctx.clearRect(0, 0, width, height)
        copy.ctx.drawImage(canvas, source.u, source.v, width, height, 0, 0, width, height)
        ctx.drawImage(copy.canvas, 0, 0, width, height, -left, -feet, width, height)
      }
      ctx.restore()
    }
  }
  return canvas
}
