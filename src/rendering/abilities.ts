import type { CombatCue, CombatEffect } from '../world.ts'
import { directions } from './troop.ts'

export const blast = { size: 64, frames: 9, feet: 40 }
export const pulse = { size: 32, frames: 6, feet: 24 }
export const fireArrow = { size: 24, frames: 4 }
const pulseX = blast.size * blast.frames
const fireX = pulseX + 2 * pulse.size * pulse.frames
const slots = { shieldWall: 0, shields: 1, wideBrush: 2, sappers: 3 }
export const cueKinds = ['rush', 'cover', 'disrupt', 'expose', 'poison'] as const
type Pulse = Exclude<CombatEffect['kind'], 'phoenix' | 'soulHarvest' | 'bloodSacrifice'>

function isCue(kind: Pulse): kind is CombatCue {
  return !(kind in slots)
}

export function pulseTile(kind: Pulse, frame: number) {
  // The cue strip sits above the ability row, between the smoke and street props.
  if (isCue(kind)) {
    // Keep faces clear and show a simultaneous interruption and exposure on opposite sides.
    const offset = kind === 'cover' || kind === 'expose' ? 12 : -12
    return { u: 2480 + (cueKinds.indexOf(kind) * pulse.frames + frame) * pulse.size, v: -pulse.size, offset }
  }
  const slot = slots[kind]
  return { u: pulseX + (slot % 2 * pulse.frames + frame) * pulse.size, v: Math.floor(slot / 2) * pulse.size, offset: 0 }
}

export function fireTile(dir: number, frame: number) {
  return { u: fireX + (frame % 2 * directions + dir) * fireArrow.size, v: Math.floor(frame / 2) * fireArrow.size }
}
