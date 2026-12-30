import { emblem } from '../emblems.ts'
import { cooldown, duration, type Spell } from '../progression.ts'
import { spells } from '../progression-labels.ts'
import { stepMs, type GameSnapshot } from '../world.ts'

export function spellDetails(id: Spell) {
  const { name, effect } = spells[id]
  return { name, effect: `${effect} ${duration}s · ${cooldown}s cooldown`, icon: emblem(id) }
}

export function spellStatus(id: Spell, frame: GameSnapshot | undefined) {
  const start = frame?.castAt[id]
  const elapsed = frame && start !== undefined ? Math.floor(((frame.summonTick ?? frame.tick) - start) * stepMs / 1000) : cooldown
  const active = elapsed < duration
  return { active, seconds: Math.max(0, (active ? duration : cooldown) - elapsed) }
}
