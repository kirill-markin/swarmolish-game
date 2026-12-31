import type { MaterialRecipe } from '../content/materials.ts'
import { powerImpactTicks } from '../world.ts'
import { paintNumbers, unitBar } from './numbers.ts'
import { paintShadows } from './shadows.ts'
import { paintRange } from './bombard.ts'
import { paintSummon } from './summon.ts'
import { paintVanish } from './vanish.ts'
import { paintAbilities } from './abilities.ts'
import { paintRings } from './effects.ts'
import { landscapeHeight, paintLandmarks } from './landscape.ts'
import { pixels } from './pixels.ts'
import { collapseFrames } from './keep.ts'
import { paintOutpostEffects } from './outposts.ts'
import { abilityY, atlasWidth, damageY, landscapeY } from './sheet.ts'
import { castleY, directions } from './troop.ts'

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
  stone: { u: 0, v: castleY, damage: damageY, collapse: collapseTiles },
} satisfies Record<MaterialRecipe, ReturnType<typeof sideKeepFrames>>

export function keepFrames(recipe: MaterialRecipe) {
  return keepVariants[recipe]
}

export const impact = { u: 144, v: castleY, size: 16, frames: powerImpactTicks.single }
export const flame = { u: 144, v: castleY + 110, size: 24 }

export function atlas(): OffscreenCanvas {
  const brush = pixels(atlasWidth, atlasHeight)
  const { canvas, box } = brush
  paintRings(brush)
  paintAbilities(brush, abilityY)
  paintLandmarks(brush, landscapeY)
  paintRange(brush)
  paintOutpostEffects(brush)
  paintShadows(brush)
  paintNumbers(brush)

  const { u, v, height } = unitBar
  box(u, v, 1, height, '#251c32')
  box(u + 1, v, 1, height, '#4e3947')
  for (const [team, [glint, fill, shade]] of [
    ['#cbffd5', '#78eba4', '#339760'],
    ['#ffe09c', '#ff6945', '#cd3540'],
  ].entries()) {
    box(u + 2 + team, v, 1, 2, glint)
    box(u + 2 + team, v + 2, 1, 3, fill)
    box(u + 2 + team, v + 5, 1, 1, shade)
  }

  paintFlashes(brush)
  paintVanish(brush, directions, atlasWidth)
  paintSummon(brush)
  return canvas
}

export function paintFlashes({ box, oval }: ReturnType<typeof pixels>) {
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
}
