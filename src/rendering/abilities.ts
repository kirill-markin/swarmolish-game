import { bombard } from '../content/bombard.ts'
import { projection, type CombatEffect } from '../world.ts'
import type { pixels } from './pixels.ts'
import { directions } from './troop.ts'

type Brush = ReturnType<typeof pixels>

export const blast = { size: 64, frames: 9, feet: 40 }
export const pulse = { size: 32, frames: 6, feet: 24 }
export const fireArrow = { size: 24, frames: 4 }
const pulseX = blast.size * blast.frames
const fireX = pulseX + 2 * pulse.size * pulse.frames
const siteMarksX = fireX + 2 * directions * fireArrow.size
export const cinderTile = { u: siteMarksX, v: 0, width: 80, height: 60 }
export const gustTile = { u: siteMarksX + cinderTile.width, v: 0, width: 32, height: 24 }
const slots = { shieldWall: 0, shields: 1, reserves: 2, sappers: 3 }

export function pulseTile(kind: CombatEffect['kind'], frame: number) {
  const slot = kind === 'rush' ? slots.reserves : kind === 'cover' ? slots.shields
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

function paintSiteMarks({ box, oval, line }: Brush, row: number): void {
  const x = cinderTile.u + cinderTile.width / 2, y = row + cinderTile.v + cinderTile.height / 2
  const r = bombard.blastRadius, ry = Math.round(r * projection)
  oval(x, y, r, ry, '#4b1f43b3')
  oval(x, y, r - 2, ry - 2, '#29172385')
  for (let i = 0; i < 24; i++) {
    const angle = i * 2.4, distance = (i % 5 + 2) / 7
    const px = x + Math.cos(angle) * r * distance
    const py = y + Math.sin(angle) * ry * distance
    box(px - 1, py, i % 2 + 2, 2, i % 3 ? '#e18554' : '#f6c275')
  }
  for (let i = 0; i < 3; i++) {
    const start = gustTile.u + 3 + i * 4, top = row + gustTile.v + 7 + i * 5
    line(start, top, start + 18, top, '#255761', 3)
    line(start, top, start + 18, top, '#d3ffff', 1)
    line(start + 18, top, start + 20, top - 3, '#d3ffff', 1)
  }
}

export function paintAbilities(brush: Brush, top: number) {
  const { ctx } = brush
  for (const kind of ['reserves', 'sappers'] as const) {
    for (let frame = 0; frame < pulse.frames; frame++) {
      const { u, v } = pulseTile(kind, frame)
      ctx.save()
      ctx.translate(u + pulse.size / 2, top + v + pulse.feet)
      ctx.globalAlpha = Math.min(1, (pulse.frames - frame) / 3)
      if (kind === 'reserves') summon(brush, frame)
      else breach(brush, frame)
      ctx.restore()
    }
  }
  paintSiteMarks(brush, top)
}
