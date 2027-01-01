import { openStorage, predictScreen, forgetScreen, type CampaignTransaction } from './campaign-storage.ts'
import type { Header, LiveBattle } from './live-save.ts'
import type { BattleArena, CampaignProgress, CampaignRecord, DecodedCampaign, campaignCodec } from './campaign-codec.ts'
import { assertCompatible, campaignVersion, encodeRecord, InvalidCampaignSave, object, whole } from './campaign-format.ts'
import { unitCatalogs } from './content/units.ts'
import { defaultPlayerColor } from './content/player-color.ts'
import { defaultMode, gameModes, type GameMode } from './game-mode.ts'
import { latestLayout } from './generation/campaign-base.ts'
import { impReward, openingMilestones } from './progression.ts'
import type { Level } from './world.ts'

export { InvalidCampaignSave, UnsupportedCampaignSave } from './campaign-format.ts'
export type { CampaignProgress } from './campaign-codec.ts'

type CampaignLoad = { needs: 'restore', arena: boolean, live: boolean, snapshot?: unknown } | LoadedCampaign
type LoadedCampaign = {
  initial: CampaignRecord | InvalidCampaignSave
  malformed?: unknown
  arena?: Level
  live?: LiveBattle
  source: 'saved' | 'new'
}

export class CampaignConflict extends Error {}

export function freshCampaign(seed: number, lineDrawn: boolean, selectedMode?: GameMode): CampaignProgress {
  const mode = selectedMode ?? defaultMode
  const { raid, onboarding } = gameModes[mode]
  const capital = { col: 0, row: 0 }
  return {
    mode, seed, layout: latestLayout, points: 0, rewards: [impReward], playerColor: defaultPlayerColor,
    openingMilestone: openingMilestones.unspent, lineDrawn: !onboarding || lineDrawn,
    ...(raid
      ? { owned: [], lastVictory: null, battle: capital }
      : { owned: [capital], lastVictory: capital, battle: null }),
  }
}

function newId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-')
}

export function newRun(progress: CampaignProgress): CampaignRecord {
  return { ...progress, runId: newId(), revision: 0 }
}

function resetRun(seed: number, mode: GameMode): CampaignRecord {
  return newRun(freshCampaign(seed, false, mode))
}

function readSave(codec: typeof campaignCodec, value: unknown): DecodedCampaign | InvalidCampaignSave {
  try {
    return codec.decode(value)
  } catch (error) {
    if (error instanceof InvalidCampaignSave) return error
    throw error
  }
}

function changedCampaign(): never {
  throw new CampaignConflict('Campaign progress changed in another tab or browser storage was cleared.')
}

// A damaged record may lack both revision and run ID. Compare its entire stored value.
function sameCampaignSnapshot(snapshot: unknown, current: unknown): boolean {
  const pending: [unknown, unknown][] = [[snapshot, current]]
  const compared = new Map<object, object>()
  const matched = new Set<object>()
  while (pending.length) {
    const [before, after] = pending.pop()!
    if (before === null || typeof before !== 'object' || after === null || typeof after !== 'object') {
      if (!Object.is(before, after)) return false
      continue
    }
    const previous = compared.get(before)
    if (previous) {
      if (previous !== after) return false
      continue
    }
    const prototype = Object.getPrototypeOf(before)
    if (prototype !== Object.getPrototypeOf(after) || matched.has(after)) return false
    if (Array.isArray(before) && Array.isArray(after)) {
      if (before.length !== after.length) return false
    } else if (prototype !== Object.prototype && prototype !== null) return false
    compared.set(before, after)
    matched.add(after)
    const keys = Object.keys(before)
    if (keys.length !== Object.keys(after).length) return false
    for (const key of keys) {
      if (!Object.hasOwn(after, key)) return false
      pending.push([Reflect.get(before, key), Reflect.get(after, key)])
    }
  }
  return true
}

export function assertCampaignReset(snapshot: unknown, current: unknown): void {
  assertCompatible(current)
  if (!sameCampaignSnapshot(snapshot, current)) changedCampaign()
}

function nextRevision(revision: number): number {
  if (revision === Number.MAX_SAFE_INTEGER) throw new InvalidCampaignSave('The saved campaign has reached its revision limit.')
  return revision + 1
}

export async function openCampaign(seed: number, selectedMode?: GameMode) {
  const mode = selectedMode ?? defaultMode
  const db = await openStorage()
  let codec: typeof campaignCodec | undefined
  let arenas: typeof import('./restore-battle-checkpoint.ts') | undefined
  let liveCodec: typeof import('./live-save.ts') | undefined
  // The shared stamp protects both writers without reading the full arena on each autosave.
  let stamp: string | undefined
  let imported = false
  function load() {
    return db.transaction<CampaignLoad>('load', (store, record, currentStamp, header, fromFile) => {
      stamp = currentStamp
      imported = fromFile === true
      if (record) {
        const value: unknown = record.value
        const arenaSaved = object(value) && Object.hasOwn(value, 'battleArena')
        const liveSaved = !!header && object(value) && value.wizardHp !== 0
        if (!codec || arenaSaved && !arenas || liveSaved && !liveCodec) {
          // Don't keep large arenas in memory while loading readers and rereading the battle.
          const snapshot = !arenaSaved && !liveSaved && object(value) && value.version === campaignVersion ? value : undefined
          return { needs: 'restore', arena: arenaSaved, live: liveSaved, snapshot }
        }
        function malformed(error: InvalidCampaignSave): CampaignLoad {
          if (!sameCampaignSnapshot(value, value)) throw error
          return { initial: error, malformed: value, source: 'saved' }
        }
        const decoded = readSave(codec, value)
        if (decoded instanceof InvalidCampaignSave) return malformed(decoded)
        const initial = decoded.campaign
        let arena: Level | undefined
        if (initial.battleArena) {
          try {
            arena = arenas!.restoreBattleArena(initial.battleArena)
          } catch (error) {
            if (error instanceof InvalidCampaignSave) return malformed(error)
            throw error
          }
        }
        let live: LiveBattle | undefined
        if (header && initial.wizardHp !== 0) {
          try {
            live = liveCodec!.readBattles(store, header, initial, decoded.oldFireballRank)
          } catch (error) {
            if (error instanceof InvalidCampaignSave) return malformed(error)
            throw error
          }
        }
        if (decoded.rewrite) {
          // Invalidate both writers in older tabs without marking the live wizard state stale.
          store.saveCampaign(codec.encode(initial))
          stamp = newId()
          store.saveStamp(stamp)
        }
        return { initial, arena, live, source: 'saved' }
      }
      // A new campaign has no user data or legacy purchases to decode.
      if (!whole(seed, 0, 0xffffffff)) throw new InvalidCampaignSave('Invalid campaign seed.')
      const first = resetRun(seed, mode)
      store.saveCampaign(encodeRecord(first, unitCatalogs))
      return { initial: first, source: 'new' }
    })
  }
  async function loadProgress(): Promise<LoadedCampaign> {
    let loaded = await load()
    // Await imports outside the transaction. A current save without a battle needs no second read.
    while ('needs' in loaded) {
      const [format, arena, live] = await Promise.all([
        import('./campaign-codec.ts'),
        loaded.arena ? import('./restore-battle-checkpoint.ts') : arenas,
        loaded.live ? import('./live-save.ts') : liveCodec,
      ])
      codec = format.campaignCodec
      arenas = arena
      liveCodec = live
      if (loaded.snapshot !== undefined) {
        const decoded = readSave(codec, loaded.snapshot)
        if (!(decoded instanceof InvalidCampaignSave)) return { initial: decoded.campaign, source: 'saved' }
      }
      loaded = await load()
    }
    return loaded
  }
  const { initial, arena, malformed, source, live } = await loadProgress().catch(error => {
    db.close()
    throw error
  })

  if (initial instanceof InvalidCampaignSave) {
    forgetScreen()
    return {
      status: 'invalid' as const,
      error: initial,
      reset: (seed: number) => db.transaction('current', (store, record, currentStamp) => {
        if (stamp !== currentStamp || !record) changedCampaign()
        assertCampaignReset(malformed, record.value)
        store.clear()
        store.saveStamp(newId())
        store.saveCampaign(codec!.encode(resetRun(seed, mode)))
      }).then(forgetScreen),
    }
  }

  const { runId, revision: initialRevision, ...progress } = initial
  let revision = initialRevision
  let defeated = progress.wizardHp === 0
  let pending = Promise.resolve()
  let recordedLevel = arena
  let recordedArena = progress.battleArena
  let sites = live?.simulation.sites ?? []

  // Finish earlier writes in this tab before checking the revision shared by all tabs.
  function enqueue<T>(action: () => Promise<T>): Promise<T> {
    const operation = pending.then(action)
    pending = operation.then(() => {}, () => {})
    return operation
  }

  async function withCampaign<T>(key: 'current' | 'load', action: (store: CampaignTransaction, current: CampaignRecord, header?: Header) => T) {
    const active = codec ??= (await import('./campaign-codec.ts')).campaignCodec
    return db.transaction(key, (store, record, currentStamp, header) => {
      if (stamp !== currentStamp) changedCampaign()
      const current = record && readSave(active, record.value)
      if (!current || current instanceof InvalidCampaignSave || current.rewrite
        || current.campaign.runId !== runId || current.campaign.revision !== revision) changedCampaign()
      return action(store, current.campaign, header)
    })
  }

  async function write(next: (current: CampaignRecord) => CampaignRecord, snapshot?: LiveBattle) {
    if (snapshot) liveCodec ??= await import('./live-save.ts')
    const nextStamp = newId()
    const updated = await withCampaign('current', (store, current) => {
      const update = next(current)
      if (update.runId !== runId || update.wizardHp === 0) {
        store.clear()
        if (imported && update.runId === runId) store.markImported()
      } else if (snapshot) liveCodec!.writeBattles(store, sites, snapshot, runId, update.revision)
      store.saveStamp(nextStamp)
      store.saveCampaign(codec!.encode(update))
      return update
    })
    if (snapshot) sites = snapshot.simulation.sites
    if (updated.runId === runId) stamp = nextStamp
    defeated = updated.wizardHp === 0
    revision = updated.revision
  }

  type Progress = Omit<CampaignProgress, 'battleArena'>
  async function save(progress: Progress, level: Level | undefined, snapshot?: LiveBattle) {
    let candidate: BattleArena | undefined
    if (level) {
      const cached = level === recordedLevel ? recordedArena : undefined
      candidate = cached ? { ...cached, ...progress.battle, layout: progress.layout } : (await import('./battle-checkpoint.ts')).recordBattleArena(progress, level)
      // Keep the compact opening independent of the city validation bundle.
      if (candidate.version >= 3 && (!cached || candidate.col !== cached.col || candidate.row !== cached.row)) {
        arenas ??= await import('./restore-battle-checkpoint.ts')
        arenas.restoreBattleArena(candidate)
      }
    }
    await write(current => {
      if (current.wizardHp === 0) throw new InvalidCampaignSave('Start a new campaign after losing your wizard.')
      if (progress.mode !== current.mode || progress.seed !== current.seed || progress.layout !== current.layout) {
        throw new InvalidCampaignSave('Cannot transfer progress to another game mode, campaign seed or map layout.')
      }
      if (progress.openingMilestone < current.openingMilestone) {
        throw new InvalidCampaignSave('Cannot undo an earned opening milestone.')
      }
      const identity = { runId, revision: nextRevision(current.revision) }
      const battle = progress.battle
      if (Boolean(level) !== Boolean(battle)) {
        throw new InvalidCampaignSave('A saved battle needs a resolved battlefield.')
      }
      return { ...progress, ...identity, ...(candidate && { battleArena: candidate }) }
    }, snapshot)
    if (level) {
      recordedLevel = level
      recordedArena = candidate
    }
    predictScreen(progress)
  }

  async function saveBattle(state: LiveBattle) {
    if (defeated) throw new InvalidCampaignSave('Start a new campaign after losing your wizard.')
    const codec = liveCodec ??= await import('./live-save.ts')
    const nextStamp = newId()
    await db.transaction('stamp', (store, record) => {
      if (record?.value !== stamp) changedCampaign()
      codec.writeBattles(store, sites, state, runId, revision)
      store.saveStamp(nextStamp)
    })
    sites = state.simulation.sites
    stamp = nextStamp
  }

  predictScreen(progress)
  return {
    status: 'ready' as const, runId, firstVisit: source === 'new', imported,
    progress, live,
    transfer: <T>(action: (store: CampaignTransaction, current: CampaignRecord, header?: Header) => T) =>
      enqueue(() => withCampaign('load', action)),
    saveBattle: (state: LiveBattle) => enqueue(() => saveBattle(state)),
    arena,
    save: (progress: Progress, level: Level | undefined, snapshot?: LiveBattle) => enqueue(() => save(progress, level, snapshot)),
    reset: (seed: number) => enqueue(() => write(current => resetRun(seed, current.mode)).then(forgetScreen)),
  }
}
