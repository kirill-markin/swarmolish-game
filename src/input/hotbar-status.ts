import { armyUnitFor } from '../content/units.ts'
import { atLimit, coolingDown, countdown, readinessLabel, recoveryLabel } from '../locale/en/hotbar-status.ts'
import { summonLimit } from '../progression.ts'
import { secondsLeft } from '../roster.ts'
import type { GameSnapshot } from '../world.ts'
import { isKingdomCast, isSpell, type Action, type Army } from './hotbar-layout.ts'
import { kingdomStatus, spellStatus, type KingdomStatus } from './spells.ts'

type Status = { active: boolean, seconds: number, capacity?: string, full?: boolean, recovery?: { deployment: string, count: number } }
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
  const recovery = frame?.deathCooldowns?.[tool]
  const next = recovery?.next ?? frame?.spawnReadyAt?.[tool]
  const seconds = next ? secondsLeft(next - (frame?.summonTick ?? frame?.tick ?? 0)) : 0
  if (limit && recovery) {
    return {
      active: false, seconds, capacity: `${count}+${recovery.count}/${limit}`, full: count + recovery.count >= limit,
      recovery: { deployment: `${count}/${limit}`, count: recovery.count },
    }
  }
  return { active: false, seconds, capacity: limit ? count + '/' + limit : '', full: !!limit && count >= limit }
}

export function statusLabel(status: Status | undefined) {
  return status ? readinessLabel(status.seconds, status.active, status.capacity) : ''
}

export function showStatus(button: HTMLButtonElement, status: Status, text: string) {
  const { recovery, full } = status
  const cooling = !!status.seconds && !status.active && !recovery
  button.classList.toggle('active', !!status.active)
  button.classList.toggle('cooling', cooling || !!full)
  const timer = status.seconds ? countdown(status.seconds) : ''
  const counter = button.querySelector('small')!
  const capacity = recovery && status.capacity && status.capacity.length > 8 ? recovery.deployment : status.capacity
  const label = recovery ? recoveryLabel(recovery.deployment, recovery.count, status.seconds) : text
  counter.classList.toggle('long-counter', (capacity?.length ?? 0) >= 7)
  counter.textContent = button.dataset.slot
    ? [timer, capacity && capacity.length > 8 ? capacity.replace('/', '/\n') : capacity].filter(Boolean).join('\n') : label
  return full ? atLimit(label) : cooling ? coolingDown(label) : label
}
