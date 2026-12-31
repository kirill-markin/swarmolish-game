import { emblem } from '../emblems.ts'
import type { Ranks, Spell } from '../progression.ts'
import { isLegendary, spellCatalog, spellStats, spellStatus as charges } from '../content/spells.ts'
import { stepMs } from '../world-core.ts'
import type { GameSnapshot } from '../world.ts'
import type { Army } from './hotbar-layout.ts'

export { isLegendary }

export function spellDetails(id: Spell, ranks?: Ranks) {
  const { name, effect } = spellCatalog[id]
  const { cooldown, duration } = spellStats(id, ranks)
  const timing = duration ? `${duration}s · ` : ''
  return { name, effect: `${effect} ${timing}${cooldown}s cooldown`, icon: emblem(id) }
}

export function spellStatus(id: Spell, frame: GameSnapshot | undefined, army?: Pick<Army, 'abilities' | 'upgrades'>) {
  const reserve = !!army?.abilities.has('magicReserve')
  const { charges: available, capacity, cooldown } = charges(id, army?.upgrades, reserve, frame?.castAt[id], frame?.summonTick ?? frame?.tick ?? 0)
  let remaining = 0
  function duration(district: GameSnapshot) {
    if (!district.magic) return
    for (const zone of district.magic) {
      if (zone.kind === id && !zone.silent) remaining = Math.max(remaining, zone.until - district.tick)
    }
  }
  if (!available && frame && spellCatalog[id].duration && !isLegendary(id)) {
    duration(frame)
    if (frame.neighbors) for (const neighbor of frame.neighbors) duration(neighbor.frame)
  }
  return {
    active: remaining > 0, seconds: available ? 0 : Math.ceil(remaining ? remaining / Math.round(1000 / stepMs) : cooldown),
    capacity: capacity > 1 ? `${available}/${capacity}` : undefined,
  }
}
