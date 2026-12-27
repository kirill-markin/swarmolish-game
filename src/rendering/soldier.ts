import { crossingTicks } from '../world.ts'
import { paintRamparts } from './rampart.ts'
import { paintBombard, reach, towerY } from './bombard.ts'
import { paintArchers } from './archer.ts'
import { armor, paintGuards } from './guard.ts'
import { paintVanish, vanishBottom } from './vanish.ts'
import { paintEffects } from './effects.ts'
import { pixels } from './pixels.ts'
import { collapse, collapseFrames, paintKeep } from './keep.ts'
import { paintOutposts } from './outposts.ts'
import { paintDamageEffects } from './damage.ts'
import { castleY, tile, troopFrames } from './troop.ts'

export const directions = 16
export const damageY = Math.max(vanishBottom, towerY + reach.size)
export const outpostY = { barracks: damageY + 152, workshop: damageY + 304, arsenal: damageY + 456 }
export const atlasHeight = outpostY.arsenal + 152
const collapseY = castleY + 152
export const collapseTiles = Array.from({ length: collapseFrames }, (_, frame) => ({
  u: (frame % 3) * 144, v: collapseY + Math.floor(frame / 3) * 152,
}))
export const bar = { u: 256, v: castleY, width: 82, height: 8 }
export const guardBar = { u: 352, v: castleY, width: 34, height: bar.height }
export const flame = { u: 144, v: castleY + 110, size: 24 }
export const shadow = { u: 144, v: castleY + 32 }
export const towerShadow = { u: 288, v: shadow.v }

// The simulation already holds the destination. Walk opposite half circles around the midpoint.
export function passOffset(angle: number, distance: number, age: number, axis: 0 | 1): number {
  const facing = angle - axis * Math.PI / 2
  const progress = Math.min(1, age / crossingTicks(distance))
  if (distance < 0) return distance * (1 - progress) * Math.cos(facing)
  const turn = Math.PI * progress
  return -distance / 2 * (Math.cos(facing) + Math.cos(facing + turn))
}

export function atlas(): HTMLCanvasElement {
  const brush = pixels(armor.u + directions * armor.width, atlasHeight)
  const { ctx, canvas, box, line, oval } = brush
  paintGuards(brush, directions)
  paintEffects(brush)
  paintArchers(brush, directions)
  paintRamparts(brush)
  paintBombard(brush, damageY)
  paintDamageEffects(brush, damageY)
  paintOutposts(brush, outpostY)
  const damaged = paintKeep(ctx, castleY, damageY)
  for (const [frame, { u, v }] of collapseTiles.entries()) {
    ctx.drawImage(collapse(damaged, frame), u, v)
  }
  oval(shadow.u + 78, shadow.v + 37, 61, 27, '#593e3777')
  oval(shadow.u + 69, shadow.v + 35, 54, 25, '#392c3266')
  for (const [x, y] of [[27, 40], [103, 52], [123, 19]]) {
    oval(shadow.u + x, shadow.v + y, 20, 12, '#392c3277')
  }
  oval(towerShadow.u + 78, towerShadow.v + 36, 26, 14, '#593e3777')
  oval(towerShadow.u + 73, towerShadow.v + 34, 22, 12, '#392c3277')

  for (const { u, v, width, height } of [bar, guardBar]) {
    box(u, v, width + 6, height + 6, '#282235')
    box(u + 2, v + 1, width + 2, 1, '#e3b571')
    box(u + 3, v + 3, width, height, '#593444')
    box(u + 2, v + height + 4, width + 2, 1, '#9d6349')
    box(u, v + height + 6, width, height, '#bd263c')
    box(u, v + height + 6, width, height - 2, '#f44939')
    box(u, v + height + 6, width, 2, '#ffb56d')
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

  for (let age = 0; age < 5; age++) {
    const x = 152 + age * 16, y = castleY + 8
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
  const ink = '#152035'
  for (let d = 0; d < directions; d++) {
    const angle = d * Math.PI * 2 / directions
    const dx = Math.cos(angle), dy = Math.sin(angle)
    for (let frame = 0; frame < troopFrames; frame++) {
      ctx.save()
      ctx.translate(d * tile + 16, frame * tile + 23)
      const glance = frame === 8 ? 1 : frame === 9 ? 2 : 0
      const relax = frame === 10 ? 1 : frame === 11 ? 2 : 0
      const stride = [0, 2, 0, -2, 0, 0, 1, 0, 0, 0, 0, 0][frame]
      const y = -6 - (stride ? 1 : 0) + Math.floor(relax / 2)
      const x = frame === 6 ? Math.round(dx * 2) : 0
      oval(0, -1, 5, 1, '#13243966')
      for (const s of [-1, 1]) {
        const foot = s * (dx * stride - dy * 2)
        box(foot - 1, -3 + s * dy * stride * 0.6, 3, 4, ink)
        box(foot - 1, -2 + s * dy * stride * 0.6, 2, 1, '#904930')
      }

      function sword() {
        const sx = x + dx * 3 - dy * 3
        const sy = y + dy * 2 + dx
        const extension = [4, 4, 4, 4, 2, 4, 9, 6, 4, 4, 5, 6][frame]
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
      // Scarf trails behind the running direction.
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
  paintVanish(brush, directions)
  return canvas
}
