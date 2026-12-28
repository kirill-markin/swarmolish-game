import { bombard } from '../content/bombard.ts'
import { abilities } from '../progression.ts'
import { projection, type CombatEffect } from '../world.ts'
import { arrowSize, arrowY } from './archer.ts'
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

function burningArrow({ ctx, canvas, oval, box, line }: Brush, dir: number, frame: number) {
  const a = dir * Math.PI * 2 / directions
  const dx = Math.cos(a), dy = Math.sin(a)
  const x = 5 * dx, y = 5 * dy
  const flicker = [1, -1, -2, 0][frame]
  oval(x, y, 6, 6, '#ff762b55')
  ctx.drawImage(canvas, dir * arrowSize, arrowY, arrowSize, arrowSize, -8, -8, arrowSize, arrowSize)
  for (const side of [-1, 1]) {
    const length = 8 + side * flicker
    const tx = x - length * dx - side * 2 * dy
    const ty = y - length * dy + side * 2 * dx - 2
    line(x - 1, y - 1, tx - 1, ty - 1, '#fa4823', 3)
    line(x, y, tx, ty, '#ffb421', 1)
    box(tx - dx * 3, ty - dy * 3 + flicker, 1, 1, '#fff493')
  }
  oval(x, y, 4, 4, '#fa4823')
  oval(x, y, 3, 3, '#ffc328')
  oval(x, y, 2, 2, '#fffad0')
}

function explosion({ ctx, oval, line, box }: Brush, frame: number) {
  const t = frame / (blast.frames - 1)
  const radius = abilities.lastBlast.radius
  const reach = radius * Math.min(1, (frame + 1) / 3)
  ctx.globalAlpha = Math.min(1, 1.15 - t)
  oval(0, 0, Math.round(reach), Math.round(reach * projection), '#ff812641')
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5
    const x = Math.cos(a), y = Math.sin(a) * projection
    const spread = (6 + t * 13) * (i % 2 ? .7 : 1)
    const lift = 5 + t * (10 + i % 3 * 4)
    const r = Math.round((i % 2 ? 6 : 8) * Math.sin(Math.PI * (.2 + .75 * t)))
    oval(x * spread, y * spread - lift, r, r, '#5e3d48')
    oval(x * spread, y * spread - lift - 2, r - 1, r - 1, frame < 4 ? '#ff6621' : '#ba8071')
  }
  if (frame < 6) {
    const r = [8, 14, 16, 13, 9, 5][frame]
    oval(0, -6, r, r, '#f83b1c')
    oval(0, -7, r - 2, r - 2, '#ffb619')
    oval(0, -7, r - 4, r - 4, '#fff7b2')
  }
  for (let i = 0; i < 14; i++) {
    const a = i * Math.PI / 7
    const dx = Math.cos(a), dy = Math.sin(a) * projection
    const x = reach * dx, y = reach * dy - (i % 3) * 24 * t * (1 - t)
    const length = Math.max(0, 11 - frame * 2)
    line(x - length * dx, y - length * dy, x, y, '#ff6a1e', 3)
    box(x, y, 2, 2, '#fff899')
  }
}

function protection({ box, line }: Brush, kind: 'shieldWall' | 'shields', frame: number) {
  const y = -9 - frame
  for (let i = 0; i < 12; i++) {
    const w = i < 7 ? 6 : 12 - i
    box(-w, y + i - 6, w * 2 + 1, 1, '#29263b')
    if (i > 0) box(1 - w, y + i - 6, w * 2 - 1, 1, '#ffcc58')
    if (i > 1 && w > 2) box(2 - w, y + i - 6, w * 2 - 3, 1, '#168cab')
  }
  if (kind === 'shieldWall') {
    box(-1, y - 3, 2, 6, '#ffffff')
    box(-3, y - 1, 6, 2, '#ffffff')
  }
  for (const s of [-1, 1]) {
    line(s * (7 + frame), y, s * (8 + frame), y - 2, '#fff996', 2)
  }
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
  for (let frame = 0; frame < blast.frames; frame++) {
    ctx.save()
    ctx.translate((frame + .5) * blast.size, top + blast.feet)
    explosion(brush, frame)
    ctx.restore()
  }
  for (const kind of Object.keys(slots) as (keyof typeof slots)[]) {
    for (let frame = 0; frame < pulse.frames; frame++) {
      const { u, v } = pulseTile(kind, frame)
      ctx.save()
      ctx.translate(u + pulse.size / 2, top + v + pulse.feet)
      ctx.globalAlpha = Math.min(1, (pulse.frames - frame) / 3)
      if (kind === 'reserves') summon(brush, frame)
      else if (kind === 'sappers') breach(brush, frame)
      else protection(brush, kind, frame)
      ctx.restore()
    }
  }
  for (let frame = 0; frame < fireArrow.frames; frame++) {
    for (let dir = 0; dir < directions; dir++) {
      const { u, v } = fireTile(dir, frame)
      ctx.save()
      ctx.translate(u + fireArrow.size / 2, top + v + fireArrow.size / 2)
      burningArrow(brush, dir, frame)
      ctx.restore()
    }
  }
  paintSiteMarks(brush, top)
}
