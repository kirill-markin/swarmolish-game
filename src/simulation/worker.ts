import { addCount } from '../kingdom-stats.ts'
import { wizardMaxHp } from '../wizard.ts'
import { stepMs } from '../world-core.ts'
import type { SimulationFrame } from './worker-client.ts'
import { createBattleHorde, extendField, recoveryDelay, type Summons } from './battle-horde.ts'
import { needsDefenses, type GameCommand, type WorkerReply } from './worker-protocol.ts'
import { createStroke } from './stroke.ts'

// The Vite worker build supplies the hashed module path.
declare const __SWARMOLISH_DEFENSE_CHUNK__: string
type Defenses = typeof import('./defenses.ts')
let defenses: Defenses | undefined
let preparing = false
let defenseFailures = 0

let horde: ReturnType<typeof createBattleHorde> | undefined
const encounters = new Map<number, ReturnType<typeof createBattleHorde>>()
const summons: Summons = { tick: 0, ready: {}, reserved: {}, castAt: {}, changes: new Map() }
let region: ReturnType<Defenses['battleRegion']> | undefined
let site: number | undefined
// Only an unfinished load can still owe the region a victory.
let standaloneSession: number | undefined
let stroke: ReturnType<typeof createStroke> | undefined
const buffers: ArrayBuffer[] = []
let pending = 0
let initial: SimulationFrame | undefined
let zoomOut: SimulationFrame['zoomOut']
let joined: number[] | undefined
let dirty = false
let paused = false
let pause: Extract<GameCommand, { type: 'pause' }> | undefined
let draining = false

function framePending(): boolean {
  return !!(initial || dirty || pause)
}

function sleeping(battle: ReturnType<typeof createBattleHorde>) {
  return paused || (region ? !region.active.some(d => d.battle === battle) : battle !== horde)
}

// Use the snapshot channel so the acknowledgement follows the last pre-pause frame.
function drain(): void {
  draining = framePending()
  if (!draining) postMessage({ type: 'drained' } satisfies WorkerReply)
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
  const snapshot: SimulationFrame = initial ?? horde.snapshot(buffers.pop())
  if (initial) initial = undefined
  else {
    dirty = false
    if (zoomOut) {
      snapshot.zoomOut = zoomOut
      zoomOut = undefined
    }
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
  if (summons.wizardLife?.vulnerable) snapshot.wizardHp = summons.wizardLife.hp
  snapshot.joined = joined
  joined = undefined
  if (summons.changes.size) snapshot.changes = summons.changes
  postMessage(snapshot, { transfer })
  summons.changes.clear()
  pending++
  if (draining) drain()
}

function prepareDefenses(): void {
  if (preparing) return
  if (defenses) {
    postMessage({ type: 'defenses-ready' } satisfies WorkerReply)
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
    postMessage({ type: 'defenses-ready' } satisfies WorkerReply)
  }, reason => {
    preparing = false
    defenseFailures++
    postMessage({ type: 'defenses-failed', message: String(reason) } satisfies WorkerReply)
  })
}

self.onmessage = ({ data }: MessageEvent<GameCommand>) => {
  switch (data.type) {
    case 'recycle':
      pending--
      // Pop the primary buffer first, then each neighbor in snapshot order.
      if (!initial) buffers.push(...data.others?.reverse() ?? [], data.buffer)
      flush()
      break
    case 'prepare-defenses':
      prepareDefenses()
      break
    case 'region': {
      if (!defenses) throw new Error('Prepare defenses before entering the world.')
      const { sessionId } = data
      region ??= defenses.battleRegion(encounters, ({ level, field }, origin) =>
        createBattleHorde(field ? extendField(level, field) : level, sessionId, defenses, summons, origin), summons, horde?.cleared ? site : undefined)
      const standalone = standaloneSession === sessionId && site !== undefined && horde ? { id: site, battle: horde } : undefined
      region.update(data, standalone)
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
      stroke?.stop()
      zoomOut = undefined
      region?.disconnect()
      region = undefined
      horde?.clearErasures()
      site = data.site
      const saved = site === undefined ? undefined : encounters.get(site)
      if (saved && data.type !== 'restart') {
        saved.equip(data.level, data.sessionId)
        horde = saved
      } else {
        if (saved?.count) addCount(summons.changes, 'army', -saved.count)
        horde = createBattleHorde(data.level, data.sessionId, needsDefenses(data.level) ? defenses : undefined, site === undefined ? undefined : summons, data.origin)
        if (data.captured) horde.settle()
      }
      if (site !== undefined) encounters.set(site, horde)
      standaloneSession = data.captured || horde.cleared ? undefined : data.sessionId
      paused = data.paused || summons.wizardLife?.hp === 0
      pause = undefined
      stroke = createStroke(horde.spawn, data.level)
      initial = horde.snapshot(buffers.pop())
      dirty = false
      flush()
      break
    }
    case 'expand':
      horde?.expand(data.field)
      break
    case 'settle':
      if (site === data.site) standaloneSession = undefined
      encounters.get(data.site)?.settle()
      dirty = true
      flush()
      break
    case 'wizard':
      if (summons.wizardLife?.hp === 0) return
      summons.wizard = data.point
      summons.wizardLife ??= { hp: data.hp ?? wizardMaxHp, vulnerable: data.vulnerable, recoverAt: summons.tick + recoveryDelay }
      summons.wizardLife.vulnerable = data.vulnerable
      // Walking at overview zoom still dismisses troops in sleeping districts.
      for (const battle of encounters.values()) {
        if (!battle.dismissDistant()) continue
        if (sleeping(battle)) battle.clearErasures()
        dirty = true
      }
      if (paused && dirty) flush()
      break
    case 'recallAll':
      stroke?.stop()
      if (site === undefined) horde?.recallAll()
      for (const battle of encounters.values()) {
        if (!battle.count) continue
        battle.recallAll()
        if (sleeping(battle)) battle.clearErasures()
      }
      dirty = true
      flush()
      break
    case 'zoom-out':
      zoomOut ??= []
      for (const [id, battle] of encounters) {
        const troops = battle.zoomOut()
        const district = region?.active.find(d => d.id === id)
        if (troops.length && district) zoomOut.push({ origin: { x: district.x, y: district.y }, troops })
        else if (troops.length && !region && battle === horde) zoomOut.push({ troops })
        if (battle !== horde && !district) battle.clearErasures()
        if (!region && battle.cleared) encounters.delete(id)
      }
      dirty = true
      flush()
      break
    case 'join':
      joined = paused || !region ? [] : region.join(data.troops)
      dirty = true
      flush()
      break
    case 'raid': {
      if (!defenses) throw new Error('Prepare defenses before starting the raid.')
      const clearing = region ? encounters.get(0) : horde
      clearing?.raid(defenses, data.view)
      break
    }
    case 'summon': {
      const { slot, request, reply } = data
      const ready = !paused && summons.reserved[slot] === undefined && summons.tick >= (summons.ready[slot] ?? 0)
      if (ready) summons.reserved[slot] = request
      reply.postMessage(ready)
      reply.close()
      break
    }
    case 'finish-summon': {
      const { slot, request, ticks } = data
      if (summons.reserved[slot] !== request) break
      delete summons.reserved[slot]
      if (ticks) summons.ready[slot] = summons.tick + ticks
      break
    }
    case 'cast':
      if (!paused && region) for (const d of region.active) d.battle.cast(data.spell)
      else if (!paused) horde?.cast(data.spell)
      break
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
      if (data.request !== undefined || summons.changes.size) {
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
    stroke?.hold()
    horde.advance()
  }
  if (life?.vulnerable && life.hp > 0 && life.hp < wizardMaxHp && summons.tick >= life.recoverAt) {
    life.hp++
    life.recoverAt = summons.tick + Math.round(1000 / stepMs)
  }
  if (life?.hp === 0) {
    paused = true
    stroke?.stop()
  }
  dirty = true
  flush()
}, stepMs)
