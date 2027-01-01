import { spellText } from '../locale/en/content.ts'
import { spellEffect } from '../locale/en/skills.ts'
import { emblem } from '../emblems.ts'
import type { Ranks, Spell } from '../progression.ts'
import { isLegendary, spellCatalog, spellStats, spellStatus as charges } from '../content/spells.ts'
import { stepMs } from '../world-core.ts'
import type { GameSnapshot } from '../world.ts'
import type { Army } from './hotbar-layout.ts'

export { isLegendary }

export function spellDetails(id: Spell, ranks?: Ranks) {
  const { name, effect } = spellText(id)
  const { cooldown, duration } = spellStats(id, ranks)
  return { name, effect: spellEffect(effect, duration, cooldown), icon: emblem(id) }
}

export function spellStatus(id: Spell, frame: GameSnapshot | undefined, army?: Pick<Army, 'abilities' | 'upgrades'>) {
  const reserve = !!army?.abilities.has('magicReserve')
  const { charges: available, capacity, cooldown } = charges(id, army?.upgrades, reserve, frame?.castAt[id], frame?.summonTick ?? frame?.tick ?? 0)
  let remaining = 0
  function duration(fields: GameSnapshot['magic'], tick: number) {
    if (!fields) return
    for (const zone of fields) {
      if (zone.kind === id && !zone.silent) remaining = Math.max(remaining, zone.until - tick)
    }
  }
  if (!available && frame && spellCatalog[id].duration && !isLegendary(id)) {
    if (frame.summonTick !== undefined) duration(frame.worldMagic, frame.summonTick)
    duration(frame.magic, frame.tick)
    if (frame.neighbors) for (const { frame: neighbor } of frame.neighbors) duration(neighbor.magic, neighbor.tick)
  }
  return {
    active: remaining > 0, seconds: available ? 0 : Math.ceil(remaining ? remaining / Math.round(1000 / stepMs) : cooldown),
    capacity: capacity > 1 ? `${available}/${capacity}` : undefined,
  }
}
