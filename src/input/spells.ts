import { raceName, spellText } from '../locale/en/content.ts'
import { conquestDisabled, spellEffect } from '../locale/en/skills.ts'
import { abilityLabels } from '../locale/en/upgrades.ts'
import type { Race } from '../content/races.ts'
import { secondsLeft } from '../roster.ts'
import { emblem } from '../emblems.ts'
import type { Ranks, Spell } from '../progression.ts'
import { isLegendary, spellCatalog, spellStats, spellStatus as charges } from '../content/spells.ts'
import { stepMs } from '../world-core.ts'
import type { GameSnapshot } from '../world.ts'
import { isKingdomCast, type Army, type KingdomCast } from './hotbar-layout.ts'

export { isLegendary }

export type KingdomStatus = { conversionReady: number, conquestRace?: Race }

export function overviewSpell(id: Spell, ranks: Ranks) {
  return spellStats(id, ranks).radius >= 200
}

export function spellDetails(id: Spell | KingdomCast, ranks?: Ranks) {
  if (isKingdomCast(id)) return { ...abilityLabels[id], icon: emblem(id) }
  const { name, effect } = spellText(id)
  const { cooldown, duration } = spellStats(id, ranks)
  return { name, effect: spellEffect(effect, duration, cooldown), icon: emblem(id) }
}

export function kingdomStatus(id: KingdomCast, frame: GameSnapshot | undefined, army: Army, kingdom: KingdomStatus) {
  if (id === 'divineConquest') {
    const mode = kingdom.conquestRace
    return { active: !!mode, seconds: 0, capacity: mode ? raceName(mode) : conquestDisabled }
  }
  const seconds = id === 'transfiguration' && !army.abilities.has('instantTransfiguration')
    ? secondsLeft(kingdom.conversionReady - (frame?.summonTick ?? frame?.tick ?? 0)) : 0
  return { active: false, seconds }
}

export function spellStatus(id: Spell, frame: GameSnapshot | undefined, army?: Pick<Army, 'abilities'>) {
  const reserve = !!army?.abilities.has('magicReserve')
  const { charges: available, capacity, cooldown } = charges(id, reserve, frame?.castAt[id], frame?.summonTick ?? frame?.tick ?? 0)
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
