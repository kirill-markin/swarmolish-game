import type { CombatEffect } from '../world.ts'
import { directions } from './troop.ts'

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
