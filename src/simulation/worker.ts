import type { NativeWorld } from './native-terrain.ts'
import type { UnitSlot } from '../content/units.ts'
import type { Spell } from '../content/spells.ts'
import { inWizardRange, wizardHealth } from '../wizard.ts'
import { stepMs } from '../world-core.ts'
import type { GameSnapshot, Level, Point } from '../world.ts'
import { createBattleHorde, extendField, recoveryDelay, type Summons } from './battle-horde.ts'
import { needsDefenses, type GameCommand } from './worker-protocol.ts'
import type { Attempt, SimulationCommand, SimulationReply } from './worker-save.ts'
import { createStroke } from './stroke.ts'

// The Vite worker build supplies the hashed module path.
declare const __SWARMOLISH_DEFENSE_CHUNK__: string
type Defenses = typeof import('./defenses.ts')
export type SimulationFrame = GameSnapshot & {
  roamingGuardians?: (Point & { id: number })[]
  output?: Summons['output'], casts?: Spell[], attempts?: Attempt[], brushErasures?: number
}
let defenses: Defenses | undefined
let saves: ReturnType<Defenses['battleSaves']> | undefined
let preparing = false
let defenseFailures = 0

let abilities: Level['abilities']
let horde: ReturnType<typeof createBattleHorde> | undefined
let origin: Point | undefined
const encounters = new Map<number, ReturnType<typeof createBattleHorde>>()
let countryHits: GameSnapshot['countryHits']
let casts: Spell[] | undefined
const emptyBrush = () => ({ summoned: 0, range: false, cap: false, cooldown: false })
const summons: Summons = {
  brush: import.meta.env?.VITE_SWARM_ANALYTICS !== 'false' ? emptyBrush() : undefined,
  output: import.meta.env?.VITE_SWARM_ANALYTICS === 'true' ? new Map() : undefined,
  tick: 0, ready: {}, reserved: {}, deployed: {}, castAt: {}, changes: new Map(),
  onHeal({ x, y }, radius, amount) {
    (countryHits ??= []).push({ kind: 'healing', x, y, radius, amount, tick: summons.tick })
  },
  onFireball(point, radius, damage, knockback) {
    (countryHits ??= []).push({ kind: 'fireball', ...point, radius, damage, knockback, tick: summons.tick })
  },
}
const reservations = new Set<number>()
const country = new Map<number, UnitSlot>()

function enterCountry(id: number, slot: UnitSlot) {
  country.set(id, slot)
  summons.deployed[slot] = (summons.deployed[slot] ?? 0) + 1
}

function leaveCountry(id: number) {
  // A join can reach the worker before a recall of the same open-country sprite.
  const slot = country.get(id)
  if (slot === undefined) return
  country.delete(id)
  summons.deployed[slot]!--
  return slot
}

let region: ReturnType<Defenses['battleRegion']> | undefined
let site: number | undefined
// Only an unfinished load can still owe the region a victory.
let standaloneSession: number | undefined
let stroke: ReturnType<typeof createStroke> | undefined
const buffers: ArrayBuffer[] = []
let pending = 0
let initial: GameSnapshot | undefined
let joined: number[] | undefined
let catastrophe: GameSnapshot['catastrophe']
let dirty = false
let paused = false
let sounds = true
let pause: Extract<GameCommand, { type: 'pause' }> | undefined
let draining = false
let saving = false

function setSounds(enabled: boolean) {
  sounds = enabled
  if (region) region.setSounds(enabled)
  else horde?.setSounds(enabled)
}

function framePending(): boolean {
  return !!(initial || dirty || pause)
}

function sleeping(battle: ReturnType<typeof createBattleHorde>) {
  return paused || (region ? !region.active.some(d => d.battle === battle) : battle !== horde)
}

// Use the snapshot channel so the acknowledgement follows the last pre-pause frame.
function drain(): void {
  draining = framePending()
  if (!draining) postMessage({ type: 'drained' } satisfies SimulationReply)
}

// Pending captures and open-country transfers must reach the page before the save.
function save(): void {
  saving = framePending()
  if (!saving) postMessage({ type: 'saved', state: saves!.save() } satisfies SimulationReply)
}

// Keep the load frame and coalesce later ticks, including victory, until a buffer returns.
function flush(): void {
  if (pending >= 3 || !framePending()) return
  // Empty regions still draw relative to the last published primary, even across skipped views.
  const primary = region?.active[0]
  if (primary) {
    site = primary.id
    horde = primary.battle
  } else if (!initial && horde?.cleared) standaloneSession = undefined
  if (!horde) return
  // During a rebuild the old frame still anchors the camera. Keep the replacement's
  // expanded terrain until the next load switches the camera to the new town.
  if (region) saves?.compact(site === undefined ? horde : encounters.get(site) ?? horde, region.active)
  const snapshot: SimulationFrame = initial ?? region?.background() ?? horde.snapshot(buffers.pop())
  if (initial) initial = undefined
  else {
    dirty = false
    if (pause) {
      snapshot.pauseRequest = pause.request
      const inspected = region?.active.find(d => d.id === pause!.district)?.battle ?? horde
      if (pause.troop !== undefined) snapshot.inspectedTroop = inspected.inspect(pause.troop)
      pause = undefined
    }
  }
  const transfer = [snapshot.data.buffer]
  if (snapshot.deathPoses?.length) transfer.push(snapshot.deathPoses.buffer)
  if (region || site !== undefined) snapshot.summonTick = summons.tick
  region?.frame(snapshot, buffers, transfer)
  saves?.activity(snapshot)
  const harvest = summons.wizardLife?.harvest
  if (harvest && summons.tick < Math.max(harvest.soulReadyAt, harvest.bloodReadyAt)) snapshot.harvestCooling = true
  if (summons.wizardLife?.vulnerable) {
    snapshot.wizardHp = summons.wizardLife.hp
    snapshot.wizardHealthLimit = wizardHealth(abilities)
    if (summons.wizardLife.phoenixUsed) snapshot.phoenixUsed = true
  }
  if (summons.worldMagic?.length) snapshot.worldMagic = defenses!.visibleFields(summons.worldMagic, summons.tick)
  if (countryHits) snapshot.countryHits = countryHits
  countryHits = undefined
  if (casts) {
    snapshot.casts = casts
    if (casts.includes('fireball')) snapshot.fireballCast = true
    casts = undefined
  }
  snapshot.joined = joined
  joined = undefined
  if (catastrophe) {
    snapshot.catastrophe = catastrophe
    transfer.push(catastrophe.survivors.buffer)
    catastrophe = undefined
  }
  if (summons.output?.size) snapshot.output = summons.output
  if (summons.changes.size) snapshot.changes = summons.changes
  if (summons.brushErasures) {
    snapshot.brushErasures = summons.brushErasures
    summons.brushErasures = 0
  }
  if (saves?.attempts.length) snapshot.attempts = saves.attempts.splice(0)
  postMessage(snapshot, { transfer })
  summons.output?.clear()
  summons.changes.clear()
  pending++
  if (draining) drain()
  if (saving) save()
}

function prepareDefenses(world: NativeWorld | undefined): void {
  if (preparing) return
  if (defenses) {
    postMessage({ type: 'defenses-ready' } satisfies SimulationReply)
    return
  }
  preparing = true
  // A worker's module map can keep a failed fetch. Retry with a fresh URL for the same chunk.
  const path = typeof __SWARMOLISH_DEFENSE_CHUNK__ === 'string' ? __SWARMOLISH_DEFENSE_CHUNK__ : './defenses.ts'
  const pendingModule: Promise<Defenses> = defenseFailures
    ? import(/* @vite-ignore */ path + '?retry=' + defenseFailures)
    : import('./defenses.ts')
  void pendingModule.then(module => {
    preparing = false
    defenses = module
    saves = module.battleSaves(module, encounters, summons, world)
    postMessage({ type: 'defenses-ready' } satisfies SimulationReply)
  }, reason => {
    preparing = false
    defenseFailures++
    postMessage({ type: 'defenses-failed', message: String(reason) } satisfies SimulationReply)
  })
}

self.onmessage = ({ data }: MessageEvent<SimulationCommand>) => {
  switch (data.type) {
    case 'restore':
      saves!.restore(data.state, data.captured, data.scars)
      break
    case 'save':
      save()
      break
    case 'invalidate-save':
      saves?.invalidate()
      break
    case 'recycle':
      pending--
      // Pop the primary buffer first, then each neighbor in snapshot order.
      if (!initial && data.buffer.byteLength) buffers.push(...data.others?.reverse() ?? [], data.buffer)
      flush()
      break
    case 'prepare-defenses':
      prepareDefenses(data.world)
      break
    case 'sounds':
      setSounds(data.enabled)
      break
    case 'region': {
      if (data.add.length) abilities = data.add[0].level.abilities
      if (!defenses) throw new Error('Prepare defenses before entering the world.')
      const { sessionId } = data
      region ??= defenses.battleRegion(encounters, ({ id, level, field, captured }, origin) => {
        const battle = createBattleHorde(field ? extendField(level, field) : level, sessionId, defenses, summons, origin)
        saves!.resume(id, battle, captured)
        return battle
      }, summons, horde?.cleared ? site : undefined, horde?.loadout)
      const standalone = standaloneSession === sessionId && site !== undefined && horde ? { id: site, battle: horde } : undefined
      region.update(data, standalone)
      region.setSounds(sounds)
      standaloneSession = undefined
      // A replacement may itself be evicted before the next buffer returns.
      if (site !== undefined) horde = encounters.get(site) ?? horde
      stroke = region.stroke
      initial = undefined
      dirty = true
      flush()
      break
    }
    case 'restart':
    case 'load': {
      abilities = data.level.abilities
      origin = data.origin
      stroke?.stop()
      region?.disconnect()
      region = undefined
      for (const battle of encounters.values()) if (battle.hunt) battle.hunt.strays = false
      horde?.clearErasures()
      site = data.site
      const saved = site === undefined ? undefined : encounters.get(site)
      if (data.type === 'restart' && saved?.count) saved.recallAll()
      if (horde && site !== undefined && horde.military.bounds.starter !== data.level.starter) {
        saves!.swapRosters(data, country)
      }
      if (saved && data.type !== 'restart') {
        saved.equip(data.level, data.sessionId, defenses)
        horde = saved
      } else {
        if (site !== undefined && data.type === 'restart') saves?.restart(site)
        const level = data.field ? extendField(data.level, data.field) : data.level
        const defended = needsDefenses(level) || (site !== undefined && saves?.has(site))
        horde = createBattleHorde(level, data.sessionId, defended ? defenses : undefined, site === undefined ? undefined : summons, data.origin)
        if (site !== undefined) saves?.resume(site, horde, data.captured)
        if (data.captured && !data.level.town && !horde.cleared) horde.settle()
      }
      if (site !== undefined) {
        encounters.set(site, horde)
        horde.magic?.project(summons.worldMagic ?? [], origin ?? { x: 0, y: 0 }, site)
      }
      standaloneSession = data.captured || horde.cleared ? undefined : data.sessionId
      setSounds(data.sounds ?? sounds)
      paused = data.paused || summons.wizardLife?.hp === 0
      pause = undefined
      stroke = createStroke(horde.spawn, horde.brushWidth)
      initial = horde.snapshot(buffers.pop())
      dirty = false
      flush()
      break
    }
    case 'expand':
      horde?.expand(data.field)
      break
    case 'rebuild': {
      const { entry: { id, level, field }, sessionId, origin } = data
      if (!paused || !defenses || !saves) throw new Error('Rebuilding requires a paused town.')
      const battle = createBattleHorde(field ? extendField(level, field) : level, sessionId, defenses, summons, origin)
      battle.setSounds(sounds)
      saves.rebuild(id, battle, data.landing)
      battle.magic?.project(summons.worldMagic ?? [], origin, id)
      joined = defenses.settleArmy(battle, origin, data.troops, summons)
      for (const id of joined) leaveCountry(id)
      encounters.set(id, battle)
      dirty = true
      flush()
      break
    }
    case 'catastrophe':
      catastrophe = saves!.catastrophe(data.impacts, data.sites)
      if (site !== undefined && data.sites.includes(site)) standaloneSession = undefined
      dirty = true
      flush()
      break
    case 'settle':
      if (site === data.site) standaloneSession = undefined
      saves?.settle(data.site)
      encounters.get(data.site)?.settle()
      dirty = true
      flush()
      break
    case 'presence':
      summons.presence = data.field ? defenses!.indexPresence(data.field) : undefined
      break
    case 'wizard':
      if (summons.wizardLife?.hp === 0) return
      if (data.abilities) abilities = data.abilities
      summons.wizard = data.point
      summons.wizardLife ??= { hp: data.hp ?? wizardHealth(abilities), vulnerable: data.vulnerable, recoverAt: summons.tick + recoveryDelay }
      summons.wizardLife.vulnerable = data.vulnerable
      if (data.phoenixUsed) summons.wizardLife.phoenixUsed = true
      if (saves?.dismiss(data.point, abilities)) dirty = true
      for (const battle of encounters.values()) {
        if (!battle.dismissDistant(abilities)) continue
        if (sleeping(battle)) battle.clearErasures()
        dirty = true
      }
      if (paused && dirty) flush()
      break
    case 'recallAll':
      stroke?.stop()
      saves?.dismiss()
      if (site === undefined) horde?.recallAll()
      for (const battle of encounters.values()) {
        if (!battle.count) continue
        battle.recallAll()
        if (sleeping(battle)) battle.clearErasures()
      }
      dirty = true
      flush()
      break
    case 'restore-country':
      for (const { id, slot } of data.troops) enterCountry(id, slot)
      break
    case 'leave-country': {
      const slot = leaveCountry(data.id)
      if (data.cause === 'death' && defenses && slot === defenses.demolitionSlot) defenses.loseDemolition(summons, summons.tick)
      break
    }
    case 'guardian-occupancy':
      for (const [id, battle] of encounters) {
        if (battle.hunt) battle.hunt.strays = data.sites.includes(id)
      }
      break
    case 'join':
      joined = paused || !region ? [] : region.join(data.troops)
      for (const id of joined) leaveCountry(id)
      dirty = true
      flush()
      break
    case 'raid': {
      if (!defenses) throw new Error('Prepare defenses before starting the raid.')
      const clearing = region ? encounters.get(0) : horde
      if (clearing?.raid(defenses, data.view)) {
        saves!.attempts.push({ site: 0, outcome: 'started' })
        dirty = true
      }
      break
    }
    case 'brush-result':
      data.reply.postMessage(summons.brush)
      data.reply.close()
      summons.brush = emptyBrush()
      break
    case 'summon': {
      const { slot, request, reply } = data
      const reason: { cap?: boolean, cooldown?: boolean } = {}
      const ready = !paused && !!horde?.canSummon(slot, reason)
      if (ready) {
        reservations.add(request)
        summons.reserved[slot] = (summons.reserved[slot] ?? 0) + 1
      }
      reply.postMessage(data.detail && !ready ? reason : ready)
      reply.close()
      break
    }
    case 'finish-summon': {
      const { slot, request, ticks } = data
      if (!reservations.delete(request)) break
      summons.reserved[slot]!--
      if (data.placed !== undefined) enterCountry(data.placed, slot)
      if (ticks) summons.ready[slot] = summons.tick + ticks
      break
    }
    case 'cast': {
      if (paused || !horde) return
      const { spell, target, end } = data
      const wizard = summons.wizard
      const reaches = (point: Point) => !wizard || inWizardRange(wizard, point, abilities) || summons.presence?.casts(point)
      if (!reaches(target) || end && !reaches(end)) return
      const local = (p: Point) => origin ? { x: p.x - origin.x, y: p.y - origin.y } : p
      const accepted = region ? region.cast(data)
        : site === undefined ? horde.cast(spell, local(target), end && local(end))
        : defenses?.castWorld(summons, horde.loadout, data, [{ x: origin?.x ?? 0, y: origin?.y ?? 0, id: site, battle: horde }], site)
      if (!accepted) return
      (casts ??= []).push(spell)
      if (spell === 'fireball') {
        dirty = true
        flush()
      }
      break
    }
    case 'select':
      if (region) return region.select(data.tool)
      stroke?.setEraser(data.tool === 'eraser' ? horde?.erase : undefined)
      if (data.tool !== 'eraser') horde?.select(data.tool)
      break
    case 'suppress-hold':
      stroke?.suppressHold()
      break
    case 'stop':
      stroke?.stop()
      break
    case 'pause':
      paused = true
      stroke?.stop()
      if (data.request !== undefined || summons.output?.size || summons.changes.size || summons.brushErasures || saves?.attempts.length) {
        pause = data
        flush()
      }
      break
    case 'drain':
      drain()
      break
    case 'resume':
      if (summons.wizardLife?.hp === 0) return
      horde?.clearErasures()
      if (region) for (const d of region.active) d.battle.clearErasures()
      paused = false
      pause = undefined
      break
    default:
      if (paused || !horde) return
      stroke?.sample(data)
      if (data.type === 'down' || horde.cleared) {
        dirty = true
        flush()
      }
  }
}

setInterval(() => {
  const life = summons.wizardLife
  if (paused || !horde || life?.hp === 0) return
  summons.tick++
  if (region) region.advance()
  else {
    if (summons.worldMagic?.length) defenses!.advanceWorldMagic(summons)
    stroke?.hold()
    horde.advance()
  }
  if (life && defenses) defenses.recoverWizard(life, abilities, summons.tick)
  if (life?.hp === 0) {
    paused = true
    stroke?.stop()
  }
  dirty = true
  flush()
}, stepMs)
