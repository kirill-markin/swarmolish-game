import { openStorage, predictScreen, forgetScreen, type CampaignTransaction } from './campaign-storage.ts'
import type { Header, LiveBattle } from './live-save.ts'
import type { CampaignProgress, CampaignRecord } from './campaign-codec.ts'
import { campaignVersion, encodeRecord, InvalidCampaignSave, object, whole } from './campaign-format.ts'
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
    mode, seed, layout: mode === 'campaign' ? latestLayout : 12, points: 0, rewards: [impReward], playerColor: defaultPlayerColor,
    openingMilestone: openingMilestones.unspent, lineDrawn: !onboarding || lineDrawn,
    ...(raid
      ? { owned: [], lastVictory: null, battle: capital }
      : { owned: [capital], lastVictory: capital, battle: null }),
  }
}

export function newId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-')
}

export function newRun(progress: CampaignProgress): CampaignRecord {
  return { ...progress, runId: newId(), revision: 0 }
}

export function resetRun(seed: number, mode: GameMode): CampaignRecord {
  return newRun(freshCampaign(seed, false, mode))
}

export function changedCampaign(): never {
  throw new CampaignConflict('Campaign progress changed in another tab or browser storage was cleared.')
}

export async function openCampaign(seed: number, selectedMode?: GameMode) {
  const mode = selectedMode ?? defaultMode
  const db = await openStorage()
  let persistence: typeof import('./campaign-writer.ts') | undefined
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
        if (!persistence || arenaSaved && !arenas || liveSaved && !liveCodec) {
          // Don't keep large arenas in memory while loading readers and rereading the battle.
          const snapshot = !arenaSaved && !liveSaved && object(value) && value.version === campaignVersion ? value : undefined
          return { needs: 'restore', arena: arenaSaved, live: liveSaved, snapshot }
        }
        function malformed(error: InvalidCampaignSave): CampaignLoad {
          if (!persistence!.sameCampaignSnapshot(value, value)) throw error
          return { initial: error, malformed: value, source: 'saved' }
        }
        const decoded = persistence.readSave(value)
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
          store.saveCampaign(persistence.campaignCodec.encode(initial))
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
        import('./campaign-writer.ts'),
        loaded.arena ? import('./restore-battle-checkpoint.ts') : arenas,
        loaded.live ? import('./live-save.ts') : liveCodec,
      ])
      persistence = format
      arenas = arena
      liveCodec = live
      if (loaded.snapshot !== undefined) {
        const decoded = persistence.readSave(loaded.snapshot)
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
        persistence!.assertCampaignReset(malformed, record.value)
        store.clear()
        store.saveStamp(newId())
        store.saveCampaign(persistence!.campaignCodec.encode(resetRun(seed, mode)))
      }).then(forgetScreen),
    }
  }

  const { runId, revision: initialRevision, ...progress } = initial
  type Writer = ReturnType<typeof import('./campaign-writer.ts').campaignWriter>
  const session = { db, initial, arena, live, stamp, imported }
  let pending: Promise<Writer> | undefined
  function writer() {
    return pending ??= import('./campaign-writer.ts').then(module => module.campaignWriter(session)).catch(error => {
      pending = undefined
      throw error
    })
  }
  predictScreen(progress)
  return {
    status: 'ready' as const, runId, firstVisit: source === 'new', imported,
    progress, live, arena,
    transfer: <T>(action: (store: CampaignTransaction, current: CampaignRecord, header?: Header) => T) =>
      writer().then(active => active.transfer(action)),
    saveBattle: (state: LiveBattle) => writer().then(active => active.saveBattle(state)),
    save: (...args: Parameters<Writer['save']>) => writer().then(active => active.save(...args)),
    reset: (seed: number) => writer().then(active => active.reset(seed)),
  }
}
