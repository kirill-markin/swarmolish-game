import { guard, type Guard } from '../content/creatures.ts'
import { projection, type GuardSnapshot } from '../world.ts'
import { idlePose } from './idle.ts'
import type { pixels } from './pixels.ts'

type Brush = ReturnType<typeof pixels>

const ink = '#282235', steel = '#514759', glint = '#a6b0c2'
const red = '#d83238', shade = '#851c36', gold = '#ffcb44', light = '#ffedbf'

// Step, body lift, lean, hammer reach and hammer height above ground.
const poses = [
  [0, 0, 0, 26, 34], [0, 1, 0, 26, 36],
  [0, 2, 1, 26, 35], [5, -1, 2, 23, 32], [0, 2, 1, 26, 34], [-5, -1, 2, 25, 31],
  [0, -4, 2, 25, 19], [0, 0, -1, 26, 40], [0, 2, -3, 21, 54],
  [0, 2, -4, 17, 58], [0, -2, 1, 29, 34],
  [0, -9, 6, 21, 8], [0, -6, 4, 22, 12], [0, -3, 2, 24, 21],
  [0, -1, 2, 26, 33], [0, -3, 4, 26, 32],
  [0, 0, 0, 23, 31], [0, 1, 0, 20, 28],
]
export const armor = { u: 512, width: 96, height: 104, feet: 74, frames: poses.length }

export function guardFrame(state: GuardSnapshot, attack: Guard['attacks'][0], tick: number) {
  const { attackTick, runPhase } = state
  if (attackTick < 0) {
    if (runPhase >= 0) return 2 + Math.floor(runPhase / 3)
    const pose = idlePose(state.x, state.y, state.idleTicks)
    return pose ? 13 + pose : Math.floor(tick / 19) % 2
  }
  const age = attackTick - attack.impactTick
  if (age < 0) {
    const t = attackTick / attack.impactTick
    return t < 0.2 ? 6 : t < 0.4 ? 7 : t < 0.65 ? 8 : t < 0.85 ? 9 : 10
  }
  const recovery = age / (attack.ticks - attack.impactTick)
  return recovery < 0.18 ? 11 : recovery < 0.37 ? 12 : recovery < 0.59 ? 13 : 0
}

function helm({ box, oval, line }: Brush, x: number, y: number, dx: number, dy: number, flutter: number) {
  // A swept horsehair crest and the same brass trim as the keep banners.
  const tail = x - dx * 15, end = y - 11 + flutter - 3 * dy
  line(x - 3, y - 19, tail - 3, end - 3, ink, 7)
  line(x - 2, y - 19, tail - 2, end - 4, shade, 5)
  line(x - 1, y - 19, tail - 1, end - 5, '#ff5739', 3)
  oval(x, y - 15, 5, 5, ink)
  oval(x, y - 15, 3, 3, red)
  box(x - 3, y - 12, 7, 4, gold)
  oval(x, y, 12, 12, ink)
  oval(x, y, 10, 10, steel)
  oval(x - 2, y - 3, 8, 7, '#768095')
  box(x - 7, y - 7, 7, 2, glint)
  const nose = x + dx * 6
  box(nose - 2, y - 10, 4, 10, gold)
  box(nose - 1, y - 9, 1, 6, light)
  box(x - 11, y - 4, 23, 3, gold)
  box(x - 9, y - 4, 10, 1, light)
  if (dy < -0.5) {
    box(x - 9, y + 3, 19, 2, ink)
    box(x - 8, y + 5, 17, 1, glint)
    return
  }
  const face = x + dx * 4
  box(face - 8, y - 2, 17, 10, ink)
  for (const side of [-1, 1]) {
    line(face + side * 2 - 1, y + 1, face + side * 6 - 1, y - 1, '#ff7426', 2)
    box(face + side * 4 - 1, y, 2, 2, '#fff786')
    box(face + side * 4 - 1, y + 5, 2, 4, glint)
  }
  box(face - 1, y - 3, 3, 12, gold)
  box(face, y - 2, 1, 5, light)
}

function maul({ box }: Brush, x: number, y: number, trim: string) {
  box(x - 11, y - 8, 23, 17, ink)
  box(x - 9, y - 6, 19, 13, steel)
  box(x - 9, y - 6, 19, 4, glint)
  box(x - 9, y - 6, 18, 1, light)
  for (const side of [-1, 1]) {
    box(x + side * 8 - 1, y - 6, 3, 13, trim)
    box(x + side * 8 - 1, y - 6, 3, 3, light)
  }
  box(x - 4, y - 3, 9, 9, ink)
  box(x - 3, y - 2, 7, 7, red)
  box(x - 1, y, 3, 3, trim)
}

function pose(brush: Brush, angle: number, frame: number) {
  const { box, line, oval } = brush
  const dx = Math.cos(angle), dy = Math.sin(angle)
  const [step, lift, lean, reach, height] = poses[frame]
  const x = dx * lean, y = -24 - lift + dy * lean * projection
  const r = guard.body.radius
  oval(0, 0, Math.round(r + 3), Math.round(r * 0.52), '#35213777')
  for (const s of [-1, 1]) {
    const foot = s * (dx * step - dy * 7)
    const ground = s * (dy * step + dx * 6) * projection
    line(x - 5, y + 3, foot - 5, ground - 10, ink, 11)
    box(foot - 4, ground - 12, 9, 9, steel)
    box(foot - 4, ground - 11, 9, 2, gold)
    box(foot - 6 + dx * 2, ground - 6, 13, 8, ink)
    box(foot - 4 + dx * 2, ground - 5, 9, 4, steel)
    box(foot - 3 + dx * 2, ground - 5, 5, 1, glint)
  }

  function weapon() {
    const side = dx < -0.01 ? -1 : 1
    const offset = height < 15 ? 6 : 20
    const hx = dx * reach + side * Math.abs(dy) * offset
    const depth = height < 15 ? reach : Math.min(6, 60 - height)
    const hy = dy * depth * projection - height
    const shoulder = x + side * 13
    const hand = shoulder + (hx - shoulder) / 3
    const grip = height < 15 ? y - 3 : height > 40 ? y - 9 : y + 7
    line(shoulder - 5, y - 6, hand - 5, grip - 5, ink, 11)
    const endX = hand + (hand - hx) / 3, endY = grip + (grip - hy) / 3
    line(endX - 3, endY - 3, hx - 3, hy - 3, ink, 7)
    line(endX - 1, endY - 1, hx - 1, hy - 1, '#bb6631', 3)
    line(endX, endY, hx, hy, gold, 1)
    oval(hand, grip, 6, 6, ink)
    oval(hand, grip, 4, 4, steel)
    box(hand - 3, grip - 3, 6, 2, glint)
    maul(brush, hx, hy, frame === 9 || frame === 10 ? '#fffca1' : gold)
  }
  const front = dy >= -0.01
  if (!front) weapon()
  box(x - 13, y - 10, 27, 24, ink)
  box(x - 11, y - 8, 23, 20, shade)
  box(x - 10, y - 7, 17, 18, red)
  box(x - 11, y + 5, 23, 4, ink)
  box(x + dx * 7 - 3, y + 4, 7, 6, gold)
  box(x + dx * 7 - 1, y + 5, 3, 3, shade)
  for (const s of [-1, 1]) {
    const arm = x + s * (10 + 5 * Math.abs(dy)), top = y - 4 + s * dx * 4
    oval(arm, top + 8, 6, 7, ink)
    box(arm - 4, top + 8, 9, 4, steel)
    oval(arm, top, 9, 9, ink)
    oval(arm, top, 7, 7, shade)
    oval(arm - 1, top - 2, 6, 5, red)
    box(arm - 4, top - 5, 6, 2, '#ff8552')
    box(arm - 7, top + 2, 15, 3, gold)
    box(arm - 6, top + 2, 7, 1, light)
  }
  helm(brush, x + dx * 2, y + 44 - guard.appearance.height, dx, dy, step / 2 + lift / 3)
  if (front) weapon()
}

export function paintGuards(brush: Brush, directions: number) {
  const { ctx } = brush
  for (let d = 0; d < directions; d++) {
    for (let frame = 0; frame < poses.length; frame++) {
      ctx.save()
      ctx.translate(armor.u + (d + 0.5) * armor.width, frame * armor.height + armor.feet)
      pose(brush, d * 2 * Math.PI / directions, frame)
      ctx.restore()
    }
  }
}

export function fallenGuard(brush: Brush, frame: number) {
  const { oval, box, line } = brush
  const drop = [0, 9, 21, 28, 27, 30][frame]
  oval(0, 0, 20, 6, '#35213777')
  oval(-3, -18 + drop / 2, 16, 11, ink)
  oval(-3, -18 + drop / 2, 14, 9, shade)
  box(-13, -22 + drop / 2, 21, 6, red)
  box(-15, -16 + drop / 2, 25, 3, gold)
  line(1, -6, 24, -23 + drop * 0.6, ink, 5)
  maul(brush, 23, -25 + drop * 0.6, gold)
  helm(brush, -frame * 4, -39 + drop, -0.7, 0.7, frame)
}
