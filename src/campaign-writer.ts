import { predictScreen, forgetScreen, type CampaignTransaction, type openStorage } from './campaign-storage.ts'
import type { Header, LiveBattle } from './live-save.ts'
import { campaignCodec, type BattleArena, type CampaignProgress, type CampaignRecord, type DecodedCampaign } from './campaign-codec.ts'
import { assertCompatible, InvalidCampaignSave } from './campaign-format.ts'
import { changedCampaign, newId, resetRun } from './campaign-save.ts'
import type { Level } from './world.ts'

export { campaignCodec }

export function readSave(value: unknown): DecodedCampaign | InvalidCampaignSave {
  try {
    return campaignCodec.decode(value)
  } catch (error) {
    if (error instanceof InvalidCampaignSave) return error
    throw error
  }
}

// A damaged record may lack both revision and run ID. Compare its entire stored value.
export function sameCampaignSnapshot(snapshot: unknown, current: unknown): boolean {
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

type Session = {
  db: Awaited<ReturnType<typeof openStorage>>
  initial: CampaignRecord
  arena?: Level
  live?: LiveBattle
  stamp?: string
  imported: boolean
}

export function campaignWriter({ db, initial, arena, live, stamp, imported }: Session) {
  const { runId, revision: initialRevision, ...progress } = initial
  let arenas: typeof import('./restore-battle-checkpoint.ts') | undefined
  let liveCodec: typeof import('./live-save.ts') | undefined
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
    return db.transaction(key, (store, record, currentStamp, header) => {
      if (stamp !== currentStamp) changedCampaign()
      const current = record && readSave(record.value)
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
      store.saveCampaign(campaignCodec.encode(update))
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

  return {
    transfer: <T>(action: (store: CampaignTransaction, current: CampaignRecord, header?: Header) => T) =>
      enqueue(() => withCampaign('load', action)),
    saveBattle: (state: LiveBattle) => enqueue(() => saveBattle(state)),
    save: (progress: Progress, level: Level | undefined, snapshot?: LiveBattle) => enqueue(() => save(progress, level, snapshot)),
    reset: (seed: number) => enqueue(() => write(current => resetRun(seed, current.mode)).then(forgetScreen)),
  }
}
