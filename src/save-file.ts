import * as text from './locale/en/menu.ts'
import { campaignCodec, InvalidCampaignSave, UnsupportedCampaignSave } from './campaign-codec.ts'
import { newRun, type openCampaign } from './campaign-save.ts'
import { predictScreen } from './campaign-storage.ts'
import type { KingdomStats } from './kingdom-stats.ts'
import { removeTotals, saveTotals } from './stats-storage.ts'
import { readBattles, writeBattles } from './live-save.ts'
import { encodeSave, type SaveData } from './save-file-codec.ts'

type Storage = Extract<Awaited<ReturnType<typeof openCampaign>>, { status: 'ready' }>

export async function exportSave(storage: Storage, stats: KingdomStats): Promise<Blob> {
  const { current, live } = await storage.transfer((store, current, header) => ({
    current, live: header && readBattles(store, header, current),
  }))
  const totals = stats.totals()
  if (!stats.persistent) throw new Error(text.statsUnavailable)
  return encodeSave(current, live, totals, Date.now())
}

async function validate(file: Blob, signal?: AbortSignal) {
  signal?.throwIfAborted()
  const worker = new Worker(new URL('./save-file.worker.ts', import.meta.url), { type: 'module' })
  let timer: ReturnType<typeof setTimeout> | undefined
  const listeners = new AbortController()
  try {
    return await new Promise<SaveData>((resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason), { signal: listeners.signal })
      timer = setTimeout(() => reject(new InvalidCampaignSave(text.checkTimeout)), 60000)
      worker.onerror = event => {
        event.preventDefault()
        reject(new Error(text.checkerUnavailable, { cause: event }))
      }
      worker.onmessage = ({ data }: MessageEvent<SaveData | { message: string, unsupported: boolean }>) => {
        if ('message' in data) reject(data.unsupported ? new UnsupportedCampaignSave() : new InvalidCampaignSave(data.message))
        else resolve(data)
      }
      worker.postMessage(file)
    })
  } finally {
    clearTimeout(timer)
    listeners.abort()
    worker.terminate()
  }
}

export async function applySave({ campaign, live, totals }: SaveData, storage: Storage, stats: KingdomStats) {
  const record = newRun(campaign)
  const encoded = campaignCodec.encode(record)
  // Stage counts under an unreachable key. Only the atomic campaign swap makes them visible.
  saveTotals(record.runId, totals)
  try {
    await storage.transfer(store => {
      store.clear()
      store.saveStamp(record.runId)
      store.saveCampaign(encoded)
      store.markImported()
      if (live) writeBattles(store, [], live, record.runId, record.revision)
    })
  } catch (error) {
    removeTotals(record.runId)
    throw error
  }
  stats.reset()
  predictScreen(campaign)
}

export async function prepareImport(file: Blob, signal?: AbortSignal) {
  const save = await validate(file, signal)
  return {
    campaign: save.campaign, savedAt: save.savedAt,
    apply: (storage: Storage, stats: KingdomStats) => applySave(save, storage, stats),
  }
}
