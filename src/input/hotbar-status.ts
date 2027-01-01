import { armyUnitFor } from '../content/units.ts'
import { atLimit, coolingDown, countdown, readinessLabel } from '../locale/en/tools.ts'
import { summonLimit } from '../progression.ts'
import { secondsLeft } from '../roster.ts'
import type { GameSnapshot } from '../world.ts'
import { isKingdomCast, isSpell, type Action, type Army } from './hotbar-layout.ts'
import { kingdomStatus, spellStatus, type KingdomStatus } from './spells.ts'

type Status = { active: boolean, seconds: number, capacity?: string, full?: boolean }
export function readiness(tool: Action, frame: GameSnapshot | undefined, army: Army, kingdom: () => KingdomStatus): Status | undefined {
  if (typeof tool !== 'number') {
    if (isSpell(tool)) return spellStatus(tool, frame, army)
    if (isKingdomCast(tool)) return kingdomStatus(tool, frame, army, kingdom())
    return
  }
  const spec = armyUnitFor(tool)
  const limit = summonLimit(spec, army.unitRanks[tool]!, army.bonuses)
  if (!limit && !spec.spawnCooldownTicks) return
  const count = frame?.deployed?.[tool] ?? 0
  const seconds = spec.spawnCooldownTicks ? secondsLeft((frame?.spawnReadyAt?.[tool] ?? 0) - (frame?.summonTick ?? frame?.tick ?? 0)) : 0
  return { active: false, seconds, capacity: limit ? count + '/' + limit : '', full: !!limit && count >= limit }
}

export function statusLabel(status: Status | undefined) {
  return status ? readinessLabel(status.seconds, status.active, status.capacity) : ''
}

export function showStatus(button: HTMLButtonElement, status: Status, text: string) {
  const cooling = !!status.seconds && !status.active
  button.classList.toggle('active', !!status.active)
  const full = status.full
  button.classList.toggle('cooling', cooling || !!full)
  const timer = status.seconds ? countdown(status.seconds) : ''
  const counter = button.querySelector('small')!
  const capacity = status.capacity
  counter.classList.toggle('long-counter', (capacity?.length ?? 0) >= 7)
  counter.textContent = button.dataset.slot
    ? [timer, capacity && capacity.length > 8 ? capacity.replace('/', '/\n') : capacity].filter(Boolean).join('\n') : text
  return full ? atLimit(text) : cooling ? coolingDown(text) : text
}
