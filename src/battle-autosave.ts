import { spellStatus, type Spell } from './content/spells.ts'
import type { Army } from './input/hotbar-layout.ts'
import type { LiveBattle } from './live-save.ts'
import type { createStrays } from './rendering/strays.ts'
import type { bindSimulation } from './simulation/worker-client.ts'
import type { GameSnapshot } from './world.ts'

function changedDistrict(frame: GameSnapshot, previous?: GameSnapshot) {
  if (frame.count || frame.wartime || frame.changes || frame.captures || frame.damage.length ||
    (!frame.hp.length && frame.guards.some(g => g.hp))) return true
  if (!previous || frame.warChangedAt === undefined) return false
  return frame.warChangedAt !== previous.warChangedAt || frame.keepGate?.hp !== previous.keepGate?.hp ||
    frame.hp.some((hp, i) => hp !== previous.hp[i]) || frame.wallHp.some((hp, i) => hp !== previous.wallHp[i]) ||
    frame.cityWall?.hp.some((hp, i) => hp !== previous.cityWall?.hp[i])
}

export function battleAutosave(worker: ReturnType<typeof bindSimulation>, strays: ReturnType<typeof createStrays>,
  erased: () => number, army: () => Army, write: (state: LiveBattle) => Promise<void>, report: (error: unknown) => void) {
  let timer: number | undefined
  let saving: Promise<void> | undefined
  let held = false
  let pending = false
  let stopped = false
  let last = -Infinity
  let countryCount = 0
  let cooldownUntil = -1
  let fighting = false

  function schedule(delay: number) {
    if (stopped || timer !== undefined || held) return
    timer = window.setTimeout(flush, delay)
  }

  function flush() {
    if (stopped || timer === undefined) return
    clearTimeout(timer)
    timer = undefined
    if (saving) {
      pending = true
      return
    }
    saving = persist()
  }

  async function persist() {
    last = performance.now()
    try {
      const simulation = await worker.saveSimulation()
      if (stopped || simulation.wizardLife?.hp === 0) return
      trackCooldowns(simulation.ready, simulation.castAt, simulation.tick)
      await write({ simulation, country: strays.save(), erased: erased() })
    } catch (error) {
      worker.send({ type: 'invalidate-save' })
      report(error)
      schedule(5000)
    } finally {
      saving = undefined
      if (pending) {
        pending = false
        schedule(0)
      }
    }
  }

  function changed() {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    schedule(Math.max(0, last + 1000 - performance.now()))
  }

  function trackCooldowns(ready: GameSnapshot['spawnReadyAt'], castAt: GameSnapshot['castAt'], tick: number) {
    const { abilities } = army()
    const reserve = abilities.has('magicReserve')
    cooldownUntil = -1
    for (const end of Object.values(ready ?? {})) cooldownUntil = Math.max(cooldownUntil, end!)
    for (const id of Object.keys(castAt) as Spell[]) {
      cooldownUntil = Math.max(cooldownUntil, spellStatus(id, reserve, castAt[id], tick).fullAt)
    }
  }

  function observe(frame: GameSnapshot, previous?: GameSnapshot, conversionReady?: number) {
    if (!previous) trackCooldowns(frame.spawnReadyAt, frame.castAt, frame.summonTick ?? frame.tick)
    const wasFighting = fighting
    if (frame.fighting) fighting = frame.fighting.length > 0
    const count = strays.troops.length
    if (frame.changes?.has('army') || count !== countryCount) {
      countryCount = count
      if (timer === undefined) changed()
    }
    if (timer !== undefined) return
    if (count || fighting || wasFighting || frame.harvestCooling || frame.deathCooldowns || previous?.deathCooldowns ||
      (frame.summonTick ?? 0) <= Math.max(cooldownUntil, conversionReady ?? -1) || changedDistrict(frame, previous) ||
      frame.neighbors?.some(({ id, frame }) => changedDistrict(frame, previous?.neighbors?.find(d => d.id === id)?.frame))) {
      schedule(3000)
    }
  }

  window.addEventListener('blur', () => void flush())
  window.addEventListener('pagehide', () => void flush())
  document.addEventListener('visibilitychange', () => { if (document.hidden) void flush() })
  async function hold() {
    held = true
    clearTimeout(timer)
    timer = undefined
    await saving
  }

  function release() {
    held = false
    changed()
  }

  return { observe, changed, hold, release, stop() { stopped = true; clearTimeout(timer) } }
}
