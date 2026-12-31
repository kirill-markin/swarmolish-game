import type { Header, LiveBattle } from './live-save.ts'
import {
  campaignCodec, InvalidCampaignSave, UnsupportedCampaignSave, object,
  type BattleArena, type CampaignProgress, type CampaignRecord, type DecodedCampaign,
} from './campaign-codec.ts'
import { defaultPlayerColor } from './content/player-color.ts'
import { defaultMode, gameModes, type GameMode } from './game-mode.ts'
import { latestLayout, worldLayout } from './generation/campaign-base.ts'
import { clearLegacyLesson, legacyLineDrawn } from './lesson.ts'
import { openingMilestones, siegeUnlockCaptures } from './progression.ts'
import type { UnavailableBattleArena } from './restore-battle-checkpoint.ts'
import type { Level } from './world.ts'

export { InvalidCampaignSave, UnsupportedCampaignSave, type CampaignProgress } from './campaign-codec.ts'

const storeName = 'campaign'
const slot = 'current'
type LegacyNormalizer = (value: unknown) => unknown
type CampaignLoad = { needs: 'legacy' | 'arena' | 'live' } | {
  initial: CampaignRecord | InvalidCampaignSave
  malformed?: unknown
  arena?: Level
  arenaUnavailable?: UnavailableBattleArena
  live?: LiveBattle
  source: 'saved' | 'legacy-lesson' | 'new'
}

// Tells the script in index.html what to paint before IndexedDB can be read. Never restore progress from it.
export const nextScreenKey = 'swarmolish.next-screen'

function predictScreen({ battle, lineDrawn, race, owned }: CampaignProgress): void {
  if (!race) return forgetScreen()
  const opening = !owned.length && battle?.col === 0 && battle.row === 0
  try {
    localStorage.setItem(nextScreenKey, !battle ? 'map' : opening ? (lineDrawn ? 'capital:' : 'lesson:') + race : 'battle')
  } catch (error) {
    console.warn('Cannot predict the next screen.', { error })
  }
}

function forgetScreen(): void {
  try {
    localStorage.removeItem(nextScreenKey)
  } catch (error) {
    console.warn('Cannot clear the predicted screen.', { error })
  }
}

export class CampaignConflict extends Error {}

export function freshCampaign(seed: number, lineDrawn: boolean, selectedMode?: GameMode): CampaignProgress {
  const mode = selectedMode ?? defaultMode
  const { raid, onboarding } = gameModes[mode]
  const capital = { col: 0, row: 0 }
  return {
    mode, seed, layout: latestLayout, points: 0, rewards: [], playerColor: defaultPlayerColor,
    openingMilestone: openingMilestones.factionChoice, lineDrawn: !onboarding || lineDrawn,
    ...(raid
      ? { race: null, owned: [], lastVictory: null, battle: capital }
      : { race: 'demons' as const, owned: [capital], lastVictory: capital, battle: null }),
  }
}

function newId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-')
}

function newRun(progress: CampaignProgress): CampaignRecord {
  return { ...progress, runId: newId(), revision: 0 }
}

function resetRun(seed: number, mode: GameMode): CampaignRecord {
  const update = newRun(freshCampaign(seed, false, mode))
  // Abort before replacing the save if the legacy lesson could outlive the reset.
  clearLegacyLesson()
  return update
}

function isLegacySave(value: unknown): boolean {
  return object(value) && (value.version === 1 || value.version === 2 || value.version === 3)
}

function readSave(value: unknown, normalizeLegacy: LegacyNormalizer | undefined): DecodedCampaign | InvalidCampaignSave {
  try {
    if (normalizeLegacy && isLegacySave(value)) {
      campaignCodec.assertCompatible(value)
      return { campaign: campaignCodec.decode(normalizeLegacy(value)).campaign, rewrite: true }
    }
    return campaignCodec.decode(value)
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
  campaignCodec.assertCompatible(current)
  if (!sameCampaignSnapshot(snapshot, current)) changedCampaign()
}

function nextRevision(revision: number): number {
  if (revision === Number.MAX_SAFE_INTEGER) throw new InvalidCampaignSave('The saved campaign has reached its revision limit.')
  return revision + 1
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Older clients must not open the database and reset a save format they cannot read.
    const request = indexedDB.open('swarmolish', 5)
    let blocked = false
    request.onupgradeneeded = event => {
      if (event.oldVersion === 0) request.result.createObjectStore(storeName)
    }
    request.onblocked = () => {
      blocked = true
      reject(new Error('Another tab is blocking the campaign database.'))
    }
    request.onerror = () => reject(request.error?.name === 'VersionError'
      ? new UnsupportedCampaignSave()
      : request.error)
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      if (blocked) db.close()
      else resolve(db)
    }
  })
}

function transaction<T>(db: IDBDatabase, key: 'load' | 'current' | 'stamp',
  update: (store: IDBObjectStore, record: IDBCursorWithValue | null, stamp?: string, header?: Header) => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite', { durability: 'strict' })
    const store = tx.objectStore(storeName)
    const stamp = key === 'stamp' ? undefined : store.get('stamp')
    const header = key === 'load' ? store.get('live') : undefined
    const read = store.openCursor(key === 'load' ? slot : key)
    let failure: unknown
    let saved: T
    tx.oncomplete = () => resolve(saved)
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('The campaign transaction was aborted.'))
    read.onsuccess = () => {
      try {
        saved = update(store, read.result, stamp?.result, header?.result)
      } catch (error) {
        failure = error
        tx.abort()
      }
    }
  })
}

export async function openCampaign(seed: number, selectedMode?: GameMode) {
  const mode = selectedMode ?? defaultMode
  const db = await openDatabase()
  let normalizeLegacy: LegacyNormalizer | undefined
  let arenas: typeof import('./restore-battle-checkpoint.ts') | undefined
  let liveCodec: typeof import('./live-save.ts') | undefined
  // The shared stamp protects both writers without reading the full arena on each autosave.
  let stamp: string | undefined
  function load() {
    return transaction<CampaignLoad>(db, 'load', (store, record, currentStamp, header) => {
      stamp = currentStamp
      if (record) {
        const value: unknown = record.value
        const legacy = isLegacySave(value)
        if (!normalizeLegacy && legacy) return { needs: 'legacy' }
        function malformed(error: InvalidCampaignSave): CampaignLoad {
          if (!sameCampaignSnapshot(value, value)) throw error
          return { initial: error, malformed: value, source: 'saved' }
        }
        const decoded = readSave(value, normalizeLegacy)
        if (decoded instanceof InvalidCampaignSave) return malformed(decoded)
        let initial = decoded.campaign
        let arena: Level | undefined
        let arenaUnavailable: UnavailableBattleArena | undefined
        if (initial.battleArena) {
          if (!arenas) return { needs: 'arena' }
          try {
            arena = arenas.restoreBattleArena(initial.battleArena)
          } catch (error) {
            if (error instanceof InvalidCampaignSave) return malformed(error)
            if (!(error instanceof arenas.UnavailableBattleArena)) throw error
            arenaUnavailable = error
          }
        }
        let live: LiveBattle | undefined
        if (header && initial.wizardHp !== 0) {
          if (!liveCodec) return { needs: 'live' }
          try {
            live = liveCodec.readBattles(store, header, initial)
          } catch (error) {
            if (error instanceof InvalidCampaignSave) return malformed(error)
            throw error
          }
        }
        if (decoded.rewrite) {
          // A tab with an earlier catalog may still be open on the same DB version.
          if (!legacy) initial = { ...initial, revision: nextRevision(initial.revision) }
          record.update(campaignCodec.encode(initial))
        }
        return { initial, arena, arenaUnavailable, live, source: 'saved' }
      }
      const lineDrawn = gameModes[mode].onboarding && legacyLineDrawn()
      const first = newRun(freshCampaign(seed, lineDrawn, mode))
      store.add(campaignCodec.encode(first), slot)
      return { initial: first, source: lineDrawn ? 'legacy-lesson' : 'new' }
    })
  }
  async function loadProgress() {
    let loaded = await load()
    // Load code outside IndexedDB and reread the current record before any migration.
    while ('needs' in loaded) {
      if (loaded.needs === 'legacy') normalizeLegacy = (await import('./legacy-campaign-save.ts')).normalizeLegacyCampaign
      else if (loaded.needs === 'live') liveCodec = await import('./live-save.ts')
      else arenas = await import('./restore-battle-checkpoint.ts')
      loaded = await load()
    }
    const { initial, arena } = loaded
    const siegeLoan = arena && !(initial instanceof InvalidCampaignSave)
      && initial.owned.length > 0 && initial.owned.length < siegeUnlockCaptures
      ? (await import('./battle-readiness.ts')).restoredSiegeRecruit(arena, initial) : undefined
    return { ...loaded, siegeLoan }
  }
  const { initial, arena, arenaUnavailable, siegeLoan, malformed, source, live } = await loadProgress().catch(error => {
    db.close()
    throw error
  })
  if (source === 'legacy-lesson') {
    try {
      clearLegacyLesson()
    } catch (error) {
      console.warn('Cannot clear legacy lesson progress.', { error })
    }
  }

  if (initial instanceof InvalidCampaignSave) {
    forgetScreen()
    return {
      status: 'invalid' as const,
      error: initial,
      reset: (seed: number) => transaction(db, slot, (store, record, currentStamp) => {
        if (stamp !== currentStamp || !record) changedCampaign()
        assertCampaignReset(malformed, record.value)
        store.clear()
        store.put(newId(), 'stamp')
        store.put(campaignCodec.encode(resetRun(seed, mode)), slot)
      }).then(forgetScreen),
    }
  }

  const { runId, revision: initialRevision, ...progress } = initial
  let revision = initialRevision
  let defeated = progress.wizardHp === 0
  let pending = Promise.resolve()
  let recordedLevel = arena
  let recordedArena = progress.battleArena

  // Finish earlier writes in this tab before checking the revision shared by all tabs.
  function enqueue(action: () => Promise<void>): Promise<void> {
    const operation = pending.then(action)
    pending = operation.catch(() => {})
    return operation
  }

  async function write(next: (current: CampaignRecord) => CampaignRecord) {
    const nextStamp = newId()
    const updated = await transaction(db, slot, (store, record, currentStamp) => {
      if (stamp !== currentStamp) changedCampaign()
      const current = record && readSave(record.value, normalizeLegacy)
      if (!current || current instanceof InvalidCampaignSave || current.rewrite
        || current.campaign.runId !== runId || current.campaign.revision !== revision) changedCampaign()
      const update = next(current.campaign)
      if (update.runId !== runId || update.wizardHp === 0) store.clear()
      store.put(nextStamp, 'stamp')
      store.put(campaignCodec.encode(update), slot)
      return update
    })
    if (updated.runId === runId) stamp = nextStamp
    defeated = updated.wizardHp === 0
    revision = updated.revision
  }

  type Progress = Omit<CampaignProgress, 'battleArena'>
  async function save(progress: Progress, level: Level | 'retain' | undefined) {
    let candidate: BattleArena | undefined
    if (level && level !== 'retain') {
      const cached = level === recordedLevel ? recordedArena : undefined
      candidate = cached ? { ...cached, ...progress.battle, layout: progress.layout } : (await import('./battle-checkpoint.ts')).recordBattleArena(progress, level)
      // Only the capital can restore an opening without a stronghold.
      if (candidate.version >= 3 && (!cached || candidate.col !== cached.col || candidate.row !== cached.row)) {
        arenas ??= await import('./restore-battle-checkpoint.ts')
        arenas.restoreBattleArena(candidate)
      }
    }
    await write(current => {
      if (current.wizardHp === 0) throw new InvalidCampaignSave('Start a new campaign after losing your wizard.')
      if (progress.mode !== current.mode || progress.seed !== current.seed
        || (progress.layout !== current.layout && progress.layout !== worldLayout(current.layout))) {
        throw new InvalidCampaignSave('Cannot transfer progress to another game mode, campaign seed or map layout.')
      }
      if (progress.openingMilestone < current.openingMilestone
        || (current.openingMilestone >= openingMilestones.factionLocked && progress.race !== current.race)) {
        throw new InvalidCampaignSave('Cannot undo an earned opening milestone or change a locked faction.')
      }
      const identity = { runId, revision: nextRevision(current.revision) }
      if (level === 'retain') {
        if (!arenaUnavailable || !current.battleArena || progress.battle) {
          throw new InvalidCampaignSave('There is no unavailable battlefield to retain.')
        }
        return { ...progress, ...identity, layout: current.layout, owned: current.owned, lastVictory: current.lastVictory, battle: current.battle, battleArena: current.battleArena }
      }
      const battle = progress.battle
      if (Boolean(level) !== Boolean(battle && progress.race)) {
        throw new InvalidCampaignSave('A saved battle needs a resolved battlefield and a player faction.')
      }
      return { ...progress, ...identity, ...(candidate && { battleArena: candidate }) }
    })
    if (level && level !== 'retain') {
      recordedLevel = level
      recordedArena = candidate
    }
    predictScreen(progress)
  }

  let sites = live?.simulation.sites ?? []
  async function saveBattle(state: LiveBattle) {
    if (defeated) throw new InvalidCampaignSave('Start a new campaign after losing your wizard.')
    const codec = liveCodec ??= await import('./live-save.ts')
    const nextStamp = newId()
    await transaction(db, 'stamp', (store, record) => {
      if (record?.value !== stamp) changedCampaign()
      codec.writeBattles(store, sites, state, runId, revision)
      store.put(nextStamp, 'stamp')
    })
    sites = state.simulation.sites
    stamp = nextStamp
  }

  predictScreen(arenaUnavailable ? { ...progress, battle: null } : progress)
  return {
    status: 'ready' as const, runId, firstVisit: source === 'new',
    progress, live,
    saveBattle: (state: LiveBattle) => enqueue(() => saveBattle(state)),
    arena,
    arenaUnavailable,
    siegeLoan,
    save: (progress: Progress, level: Level | 'retain' | undefined) => enqueue(() => save(progress, level)),
    reset: (seed: number) => enqueue(() => write(current => resetRun(seed, current.mode)).then(forgetScreen)),
  }
}
