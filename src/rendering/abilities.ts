import { paintMagic } from './magic-art.ts'
import type { CombatEffect } from '../world.ts'
import type { pixels } from './pixels.ts'
import { directions } from './troop.ts'

type Brush = ReturnType<typeof pixels>

export const blast = { size: 64, frames: 9, feet: 40 }
export const pulse = { size: 32, frames: 6, feet: 24 }
export const fireArrow = { size: 24, frames: 4 }
const pulseX = blast.size * blast.frames
const fireX = pulseX + 2 * pulse.size * pulse.frames
const slots = { shieldWall: 0, shields: 1, wideBrush: 2, sappers: 3 }

export function pulseTile(kind: Exclude<CombatEffect['kind'], 'phoenix' | 'soulHarvest' | 'bloodSacrifice'>, frame: number) {
  const slot = kind === 'rush' ? slots.wideBrush : kind === 'cover' ? slots.shields
    : kind === 'disrupt' || kind === 'expose' ? slots.sappers : slots[kind]
  return { u: pulseX + (slot % 2 * pulse.frames + frame) * pulse.size, v: Math.floor(slot / 2) * pulse.size }
}

export function fireTile(dir: number, frame: number) {
  return { u: fireX + (frame % 2 * directions + dir) * fireArrow.size, v: Math.floor(frame / 2) * fireArrow.size }
}

function summon({ box, oval }: Brush, frame: number) {
  oval(0, 0, 5, 2, '#47ffe588')
  for (const x of [-4, 0, 4]) {
    const y = -frame * 3 - (x ? 1 : 5)
    box(x - 1, y, 3, 1 - y, '#63ffde66')
    box(x, y - 2, 1, 5, '#fff9ae')
    box(x - 1, y, 3, 1, '#edffff')
  }
}

function breach({ box, line }: Brush, frame: number) {
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4
    const x = Math.cos(a) * (4 + 1.8 * frame)
    const y = Math.sin(a) * (4 + frame)
    line(x * .5, y * .5 - 8, x, y - 8, '#ff9221', 3)
    box(x, y - 8, 2, 2, '#ffffbc')
  }
}

export function paintAbilities(brush: Brush, top: number) {
  const { ctx } = brush
  for (const kind of ['wideBrush', 'sappers'] as const) {
    for (let frame = 0; frame < pulse.frames; frame++) {
      const { u, v } = pulseTile(kind, frame)
      ctx.save()
      ctx.translate(u + pulse.size / 2, top + v + pulse.feet)
      ctx.globalAlpha = Math.min(1, (pulse.frames - frame) / 3)
      if (kind === 'wideBrush') summon(brush, frame)
      else breach(brush, frame)
      ctx.restore()
    }
  }
  paintMagic(brush, top)
}
