import { fistImpactTick, isLegendary } from './content/spells.ts'
import { fireballFlightTicks } from './fireball.ts'
import { alongPath, measurePath } from './spell-path.ts'
import type { SpellVoice } from './spell-voices.ts'
import type { GameSnapshot, MagicEffect, Point } from './world.ts'

type Play = (voice: SpellVoice, point: Point, split: boolean) => void

function present(fields: readonly MagicEffect[] | undefined, field: MagicEffect) {
  return fields?.some(f => f.kind === field.kind && f.tick === field.tick &&
    (field.kind === 'tornado' || f.x === field.x && f.y === field.y))
}

// Follow the same clocks as drawMagic. A single delivered frame can span several ticks.
function cues(fields: readonly MagicEffect[] | undefined, before: readonly MagicEffect[] | undefined,
  now: number, previous: number, origin: Point, reduced: boolean, play: Play) {
  for (const field of fields ?? []) {
    const { kind, tick, end } = field
    if (field.silent || isLegendary(kind)) continue
    let at = tick
    let voice: SpellVoice = kind
    if (kind === 'fireball' && now < tick) {
      if (end) continue
      at -= fireballFlightTicks
      voice = 'flight'
    } else if (kind === 'giantsFist' && !reduced) {
      at = fistImpactTick(field)
    } else if (kind === 'arrowStorm' || kind === 'earthquake' || kind === 'tornado') {
      const interval = kind === 'arrowStorm' ? 10 : 15
      at += Math.floor((now - tick) / interval) * interval
    }
    if (at > now || at < previous || at === previous && present(before, field)) continue
    const path = kind === 'iceWall' && end && (field.path ?? [field, end])
    const { x, y } = path ? alongPath(path, measurePath(path).length / 2) : field
    play(voice, { x: x + origin.x, y: y + origin.y }, kind === 'fireball' && !!end)
  }
  for (const field of before ?? []) {
    if (field.silent || (field.kind !== 'protectiveDome' && field.kind !== 'iceWall')) continue
    if (now < field.until && !present(fields, field)) {
      play('shatter', { x: origin.x + field.x, y: origin.y + field.y }, false)
    }
  }
}

const worldOrigin = { x: 0, y: 0 }

export function spellCues(frame: GameSnapshot, previous: GameSnapshot, origin: Point, reduced: boolean, play: Play) {
  if (frame.summonTick !== undefined && previous.summonTick !== undefined) {
    cues(frame.worldMagic, previous.worldMagic, frame.summonTick, previous.summonTick, worldOrigin, reduced, play)
  }
  if (frame.district === previous.district && (frame.magic || previous.magic)) {
    cues(frame.magic, previous.magic, frame.tick, previous.tick, origin, reduced, play)
  }
}
