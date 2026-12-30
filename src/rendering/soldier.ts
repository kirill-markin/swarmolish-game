import { materialRecipes, type MaterialRecipe } from '../content/materials.ts'
import type { Race } from '../content/races.ts'
import { powerImpactTicks } from '../world.ts'
import { paintProps } from './prop-art.ts'
import { paintNumbers, unitBar } from './numbers.ts'
import { paintShadows } from './shadows.ts'
import { paintRamparts } from './rampart.ts'
import { paintBombard, paintBombardEffects } from './bombard.ts'
import { archerY, paintArchers, paintArrows } from './archer.ts'
import { paintVanish } from './vanish.ts'
import { paintAbilities } from './abilities.ts'
import { paintEffects } from './effects.ts'
import { landscapeHeight, paintLandmarks } from './landscape.ts'
import { pixels } from './pixels.ts'
import { collapse, collapseFrames, paintKeep } from './keep.ts'
import { paintOutposts, type SitePainter } from './outposts.ts'
import { paintDamageEffects } from './damage.ts'
import { abilityY, atlasWidth, damageY, landscapeY, siteDamageX, siteFrames } from './sheet.ts'
import { castleY, directions, tile, troopFrames } from './troop.ts'

export { directions }
const atlasHeight = landscapeY + landscapeHeight
const collapseY = castleY + 152
const collapseTiles = Array.from({ length: collapseFrames }, (_, frame) => ({
  u: (frame % 3) * 144, v: collapseY + Math.floor(frame / 3) * 152,
}))
function sideKeepFrames(v: number) {
  const u = 512
  return { u, v, damage: v + 152, collapse: collapseTiles.map(tile => ({ u: u + tile.u, v: v + 304 + tile.v - collapseY })) }
}

const keepVariants = {
  wood: sideKeepFrames(0),
  brick: sideKeepFrames(5 * 152),
  stone: { u: 0, v: castleY, damage: damageY, collapse: collapseTiles },
} satisfies Record<MaterialRecipe, ReturnType<typeof sideKeepFrames>>

export function keepFrames(recipe: MaterialRecipe) {
  return keepVariants[recipe]
}

export const bar = { u: 256, v: castleY, width: 82, height: 4, border: 2 }
export const towerBar = { ...bar, u: 400, width: 34 }
export function siteMeter(radius: number): typeof bar {
  return radius < 40 ? towerBar : bar
}

export const impact = { u: 144, v: castleY, size: 16, frames: powerImpactTicks.single }
export const flame = { u: 144, v: castleY + 110, size: 24 }

export function atlas(race: Race, site: SitePainter, walls: (brush: ReturnType<typeof pixels>) => void): OffscreenCanvas {
  const brush = pixels(atlasWidth, atlasHeight)
  const { ctx, canvas, box, line, oval } = brush
  paintEffects(brush, race)
  paintArrows(brush, directions)
  paintArchers(brush, directions, 0, archerY, tile, tile, 23)
  paintAbilities(brush, abilityY)
  paintLandmarks(brush, landscapeY)
  for (const material of materialRecipes) {
    paintRamparts(brush, race, material)
    const tower = siteFrames('bombard', material)
    paintBombard(brush, tower.u, tower.v, siteDamageX, site('bombard', material), material)
    const keep = keepFrames(material)
    const damaged = paintKeep(ctx, keep.u, keep.v, keep.damage, site('keep', material))
    for (const [frame, { u, v }] of keep.collapse.entries()) {
      ctx.drawImage(collapse(damaged, frame, material, race), u, v)
    }
  }
  paintBombardEffects(brush)
  paintDamageEffects(brush, damageY)
  paintOutposts(brush, race, site)
  paintShadows(brush)
  paintNumbers(brush)
  walls(brush)
  paintProps(brush, race)

  const { u, v, height } = unitBar
  box(u, v, 1, height, '#251c32')
  box(u + 1, v, 1, height, '#4e3947')
  for (const [team, [glint, fill, shade]] of [
    ['#bdffdf', '#50ebc1', '#1c9588'],
    ['#ffe09c', '#ff6945', '#cd3540'],
  ].entries()) {
    box(u + 2 + team, v, 1, 2, glint)
    box(u + 2 + team, v + 2, 1, 3, fill)
    box(u + 2 + team, v + 5, 1, 1, shade)
  }
  for (const { u, v, width, height, border } of [bar, towerBar]) {
    const fillY = v + height + 2 * border
    box(u, v, width + 2 * border, height + 2 * border, '#282235')
    box(u + border, v + border, width, height, '#593444')
    box(u, fillY, width, height, '#bd263c')
    box(u, fillY, width, height * .75, '#f44939')
    box(u, fillY, width, height / 4, '#ffb56d')
  }

  for (let frame = 0; frame < 4; frame++) {
    const x = flame.u + frame * flame.size + 12
    const y = flame.v + 16
    for (const offset of [-6, 0, 6]) {
      const height = (offset ? 7 : 12) + (frame * 3 + offset + 8) % 4
      const tip = x + offset + (frame % 2 ? 2 : -2)
      line(x + offset, y, tip, y - height, '#ec4124', 5)
      line(x + offset, y, tip, y - height + 4, '#ffb522', 4)
    }
    oval(x, y, 7, 4, '#ffe342')
    oval(x, y, 4, 3, '#fff5ae')
  }

  for (let age = 0; age < impact.frames; age++) {
    const x = impact.u + (age + .5) * impact.size, y = impact.v + impact.size / 2
    const r = 2 + age
    const color = age < 2 ? '#ffffce' : '#ffcc3a'
    if (age < 3) {
      oval(x, y, 3 - age, 3 - age, '#ff9226')
      box(x - r, y, r * 2 + 1, 1, color)
      box(x, y - r, 1, r * 2 + 1, color)
    }
    for (const sign of [-1, 1]) {
      box(x + sign * r, y - r, 2, 2, color)
      box(x - sign * r, y + r, 1, 1, color)
    }
  }
  paintInfantry(brush, 0, 0, tile, tile, 23)
  paintVanish(brush, directions)
  return canvas
}

export function paintInfantry({ ctx, box, line, oval }: ReturnType<typeof pixels>, u: number, v: number, width: number, height: number, feet: number) {
  const ink = '#152035'
  for (let d = 0; d < directions; d++) {
    const angle = d * Math.PI * 2 / directions
    const dx = Math.cos(angle), dy = Math.sin(angle)
    for (let frame = 0; frame < troopFrames; frame++) {
      ctx.save()
      ctx.translate(u + (d + .5) * width, v + frame * height + feet)
      const glance = frame === 8 ? 1 : frame === 9 ? 2 : 0
      const relax = frame === 10 ? 1 : frame === 11 ? 2 : 0
      const stride = [0, 2, 0, -2, 0, 0, 1, 0, 0, 0, 0, 0][frame]
      const y = -6 - (stride ? 1 : 0) + Math.floor(relax / 2)
      const x = frame === 6 ? Math.round(dx * 2) : 0
      for (const s of [-1, 1]) {
        const foot = s * (dx * stride - dy * 2)
        box(foot - 1, -3 + s * dy * stride * 0.6, 3, 4, ink)
        box(foot - 1, -2 + s * dy * stride * 0.6, 2, 1, '#904930')
      }

      function sword() {
        const sx = x + dx * 3 - dy * 3
        const sy = y + dy * 2 + dx
        const extension = [4, 4, 4, 4, 2, 4, 8, 6, 4, 4, 5, 6][frame]
        const lift = [5, 4, 5, 4, 8, 7, 0, 2, 5, 5, 3, 1][frame]
        const tx = sx + dx * extension
        const ty = sy + dy * extension * 0.7 - lift
        line(sx - 1, sy - 1, tx - 1, ty - 1, ink, 3)
        line(sx, sy, tx, ty, '#d7f3ff', 2)
        line(sx, sy, tx, ty, '#ffffff', 1)
        box(sx - 1, sy - 1, 3, 3, '#ffb733')
      }
      if (dy < 0) sword()
      box(x - 4, y - 3, 9, 7, ink)
      box(x - 3, y - 2, 7, 5, '#126696')
      box(x - 2, y - 2, 3, 4, '#14c5dc')
      box(x - 3, y + 1, 7, 1, '#563533')
      box(x, y + 1, 2, 1, '#ffe14d')
      line(x, y - 1, x - dx * 6, y - dy * 4 + 1, '#10436c', 3)
      line(x, y - 1, x - dx * 6, y - dy * 4, '#00e9ed', 2)
      const look = angle + glance * Math.PI / 6
      const hx = Math.cos(look), hy = Math.sin(look)
      ctx.save()
      ctx.translate(Math.round(hx * glance), Math.round(hy * glance / 2) + Math.ceil(relax / 2))
      oval(x, y - 5, 5, 5, ink)
      oval(x, y - 5, 4, 4, '#72869e')
      oval(x - 1, y - 6, 3, 3, '#c6e1ea')
      box(x - 2, y - 8, 3, 1, 'white')
      if (hy > -0.5) {
        box(x + hx * 2 - 3, y - 5, 7, 3, ink)
        box(x + hx * 2 - 2, y - 5, 1, 2, '#fdf6ce')
        box(x + hx * 2 + 1, y - 5, 1, 2, '#fdf6ce')
        box(x + hx * 2 - 3, y - 6, 7, 1, '#f3ffff')
      }
      box(x - 2, y - 11, 5, 3, ink)
      box(x - 1, y - 12, 3, 4, '#009acf')
      line(x, y - 12, x - hx * 4, y - 12 - hy, '#114371', 3)
      line(x, y - 12, x - hx * 4, y - 12 - hy, '#32f4fa', 2)
      ctx.restore()
      if (dy >= 0) sword()
      ctx.restore()
    }
  }
}
