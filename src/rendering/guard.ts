import type { Race, Tier } from '../content/races.ts'
import { portraitSize } from './portrait-size.ts'
import { head } from './crests.ts'
import { actionFrame, type Power } from '../content/units.ts'
import { projection, type GuardSnapshot } from '../world.ts'
import { cleave, glowing, greatsword, silver } from './greatsword.ts'
import { idlePose } from './idle.ts'
import { gold, ink, type Brush } from './masonry.ts'
import { cuirass, greave, mantle, pauldron } from './plate.ts'

// Stride, lift, lean, then grip and point in local (forward, side, height) coordinates.
const poses = [
  [0, 0, 0, 9, 17, 23, 24, 33, 56], [0, 1, 0, 9, 17, 24, 22, 33, 58],
  [0, 2, 1, 10, 17, 24, 28, 32, 54], [6, -1, 2, 7, 17, 22, 22, 34, 54],
  [0, 2, 1, 10, 17, 24, 28, 32, 54], [-6, -1, 2, 13, 16, 23, 34, 31, 51],
  [0, -3, 2, 13, 16, 18, 38, 31, 43], [0, 0, -1, 5, 17, 29, 13, 35, 60],
  [0, 1, -3, -3, 16, 35, -16, 36, 61], [0, 1, -4, -7, 16, 38, -31, 36, 55],
  [0, 0, -1, 10, 15, 35, 32, 31, 58], [0, -2, 3, 17, 12, 27, 49, 22, 40],
  [0, -6, 6, 21, 6, 14, 54, 0, 2], [0, -5, 5, 21, 3, 13, 53, -8, 2],
  [0, -2, 3, 16, 9, 17, 49, 16, 15],
  [0, -1, 2, 10, 17, 23, 26, 34, 55], [0, -2, 3, 11, 17, 22, 28, 34, 53],
  [0, 0, 0, 10, 15, 24, 28, 26, 57], [0, 1, 0, 11, 14, 26, 31, 20, 59],
]
export const armor = { u: 0, width: 116, height: 84, feet: 73, frames: poses.length }
const sweepPadding = 30

export function armorRow(frame: number) {
  const v = frame * armor.height + Math.min(3, Math.max(0, frame - 12)) * sweepPadding
  const height = armor.height + (frame >= 12 && frame <= 14 ? sweepPadding : 0)
  return { v, height }
}

export function guardFrame(state: Pick<GuardSnapshot, 'x' | 'y' | 'idleTicks' | 'runPhase' | 'attackTick'>, attack: Power, tick: number) {
  const { attackTick, runPhase } = state
  if (attackTick < 0) {
    if (runPhase >= 0) return 2 + Math.floor(runPhase / 3)
    const pose = idlePose(state.x, state.y, state.idleTicks)
    return pose ? 14 + pose : Math.floor(tick / 19) % 2
  }
  const contact = actionFrame(attack)
  const age = attackTick - contact
  if (age < 0) {
    if (age >= -2) return 11
    if (age >= -4) return 10
    const t = attackTick / contact
    return t < .2 ? 6 : t < .4 ? 7 : t < .65 ? 8 : 9
  }
  return age < 3 ? 12 : age < 8 ? 13 : age < 14 ? 14 : 0
}

export const heads = { u: armor.u, v: armorRow(armor.frames).v, size: 56 }
export function headFrame(angle: number, frame: number, tier: Tier, directions: number) {
  const [, lift, lean] = poses[frame]
  const look = angle + (frame === 15 ? .35 : frame === 16 ? .75 : 0)
  const d = (Math.round(look * directions / (2 * Math.PI)) + directions) % directions
  return {
    x: Math.round(Math.cos(angle) * lean) + Math.round(Math.cos(angle) * 2) - heads.size / 2,
    y: Math.round(Math.sin(angle) * lean * projection) - 41 - lift - 30,
    u: heads.u + d * heads.size, v: heads.v + tier * heads.size, size: heads.size,
  }
}

function pose(brush: Brush, angle: number, frame: number, race: Race) {
  const { box, line, oval } = brush
  const dx = Math.cos(angle), dy = Math.sin(angle)
  const [step, lift, lean, grip, side, height] = poses[frame]
  function project(forward: number, lateral: number, up: number) {
    return {
      x: Math.round(dx * forward - dy * lateral),
      y: Math.round((dy * forward + dx * lateral) * projection - up),
    }
  }
  const { x, y } = project(lean, 0, 25 + lift)
  const hand = project(grip, side, height)
  // Keep the raised blade clear of the visor even when it points into the camera.
  function blade(index: number) {
    const [, , , , , , forward, lateral, up] = poses[index]
    if (index >= 12 && index <= 14) {
      // Finish just off the shoulder when the torso would hide the entire blade.
      return project(forward, lateral + 19 * Math.max(0, -dy) ** 8, up)
    }
    const point = project(forward, lateral, up)
    const direction = index >= 7 && index <= 11 ? point.x : dx * 24 - dy * 33
    const extent = Math.max(Math.abs(point.x), 33)
    return { x: direction < 0 ? -extent : extent, y: Math.max(-65, Math.min(point.y, 3 - up)) }
  }
  const tip = blade(frame)
  const near = dx < 0 ? -1 : 1
  const stride = step || (frame >= 6 && frame <= 14 ? 4 : 1)
  const demon = race === 'demons'

  function arm(s: number) {
    const shoulder = project(lean, s * 13, 28 + lift)
    const fist = s === 1 ? hand : project(lean + 6 - step, -15, 17 + lift)
    line(shoulder.x - 5, shoulder.y - 5, fist.x - 5, fist.y - 5, ink, 11)
    line(shoulder.x - 3, shoulder.y - 3, fist.x - 3, fist.y - 3, '#666786', 7)
    pauldron(brush, shoulder.x, shoulder.y)
    if (s === 1) {
      if (frame === 11 || frame === 12) cleave(brush, hand, tip, blade(frame - 1))
      greatsword(brush, hand, tip, frame >= 9 && frame <= 12 ? glowing : demon ? { edge: '#ffac37', face: '#e92733', shade: '#70203e' } : silver)
    }
    oval(fist.x, fist.y, 6, 6, ink)
    oval(fist.x, fist.y, 4, 4, '#545474')
    box(fist.x - 3, fist.y - 3, 6, 3, '#acbed1')
    box(fist.x - 3, fist.y - 3, 4, 1, '#e9faff')
    box(fist.x - 3, fist.y + 2, 6, 1, gold)
  }

  function cape() {
    if (!demon) return mantle(brush, x, y - 6, dx, dy, Math.abs(step) + lean)
    const membrane = '#821637'
    function wingColumn(u: number, top: number, hem: number, color: string) {
      box(u, top - 2, 1, hem - top + 5, ink)
      box(u, top, 1, hem - top, color)
      box(u, top, 1, 3, '#ef4136')
      box(u, top, 1, 1, '#ff9d47')
    }

    for (const s of [-near, near]) {
      let previous: { u: number, top: number, hem: number } | undefined
      for (let i = 0; i <= 30; i++) {
        const { x: u, y: v } = project(lean - 8 - i * .28, s * i, 25 + lift)
        const top = v - Math.round(i * .9) + Math.max(0, i - 22) * 2
        const hem = v + 11 - Math.round(i * .6 + 5 * Math.abs(Math.sin(i * Math.PI / 10)))
        if (previous) {
          for (let column = Math.min(previous.u, u) + 1; column < Math.max(previous.u, u); column++) {
            const t = (column - previous.u) / (u - previous.u)
            wingColumn(column, Math.round(previous.top + (top - previous.top) * t),
              Math.round(previous.hem + (hem - previous.hem) * t), membrane)
          }
        }
        wingColumn(u, top, hem, i % 10 ? membrane : ink)
        previous = { u, top, hem }
      }
    }
  }
  if (dy >= 0) cape()
  for (const s of [-near, near]) {
    const foot = project(s * stride, s * 7, 0)
    greave(brush, foot.x, foot.y, dx)
  }
  const behind = (s: number) => s * dx + dy * .7 < -.1
  for (const s of [-near, near]) if (behind(s)) arm(s)
  cuirass(brush, x, y, dx, dy)
  if (dy < 0) cape()
  for (const s of [-near, near]) if (!behind(s)) arm(s)
}

export function paintGuards(brush: Brush, directions: number, race: Race, portraits: OffscreenCanvas, column: number) {
  const { ctx } = brush
  for (let d = 0; d < directions; d++) {
    const angle = d * 2 * Math.PI / directions
    for (const tier of [0, 1, 2] as const) {
      const x = heads.u + d * heads.size + heads.size / 2, y = heads.v + tier * heads.size + 30
      if (tier === 0 && column >= 0 && Math.sin(angle) > -.52) {
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(Math.cos(angle) < 0 ? -1 : 1, 1)
        ctx.drawImage(portraits, column, 0, portraitSize, portraitSize, -17, -20, 34, 34)
        ctx.restore()
      } else head(brush, race, tier, x, y, Math.cos(angle), Math.sin(angle))
    }
    for (let frame = 0; frame < poses.length; frame++) {
      const { v } = armorRow(frame)
      ctx.save()
      ctx.translate(armor.u + (d + 0.5) * armor.width, v + armor.feet)
      pose(brush, angle, frame, race)
      ctx.restore()
    }
  }
}

export function fallenGuard(brush: Brush, frame: number, race: Race, tier: Tier) {
  const drop = [0, 9, 21, 28, 27, 30][frame]
  mantle(brush, -3, -34 + drop / 2, 0, -1, 0)
  pauldron(brush, 8, -20 + drop / 2)
  greatsword(brush, { x: 7, y: -11 + drop / 3 }, { x: 34, y: -32 + drop }, race === 'demons' ? glowing : silver)
  head(brush, race, tier, -frame * 4, -37 + drop, -.7, .7)
}
