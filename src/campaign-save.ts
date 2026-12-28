import type { Race } from './content/races.ts'
import type { Location } from './generation/campaign.ts'
import { clearLegacyLesson, legacyLineDrawn } from './lesson.ts'
import { plans, upgradeCost, upgradeTree, type Reward, type Rewards, type TreeNode } from './progression.ts'

type Settlement = Pick<Location, 'col' | 'row'>
export type CampaignProgress = Readonly<{
  seed: number
  points: number
  rewards: Rewards
  race: Race
  owned: readonly Settlement[]
  lastVictory: Settlement | null
  battle: Settlement | null
  lineDrawn: boolean
}>

const version = 1
const storeName = 'campaign'
const slot = 'current'
type Save = CampaignProgress & { version: typeof version, runId: string, revision: number }

// Tells the script in index.html what to paint before IndexedDB can be read. Never restore progress from it.
export const nextScreenKey = 'swarmolish.next-screen'

function predictScreen({ battle, lineDrawn }: CampaignProgress): void {
  try {
    localStorage.setItem(nextScreenKey, !battle ? 'map' : lineDrawn ? 'battle' : 'lesson')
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
export class InvalidCampaignSave extends Error {}

export function freshCampaign(seed: number, lineDrawn: boolean): CampaignProgress {
  return { seed, points: 0, rewards: [], race: 'humans', owned: [], lastVictory: null, battle: { col: 0, row: 0 }, lineDrawn }
}

function newRun(progress: CampaignProgress): Save {
  const runId = crypto.getRandomValues(new Uint32Array(4)).join('-')
  return { ...progress, version, runId, revision: 0 }
}

function resetRun(seed: number): Save {
  const update = newRun(freshCampaign(seed, false))
  // Abort before replacing the save if the legacy lesson could outlive the reset.
  clearLegacyLesson()
  return update
}

function invalidSave(): never {
  throw new InvalidCampaignSave('The saved campaign is damaged or uses an unsupported format.')
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function whole(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

function settlement(value: unknown): Settlement {
  // Keep the generator's paired settlement IDs within safe integer precision.
  const limit = 2 ** 24 - 1
  if (!object(value) || !whole(value.col, -limit, limit) || !whole(value.row, -limit, limit)) invalidSave()
  return { col: value.col, row: value.row }
}

function availableReward(node: TreeNode, value: Record<string, unknown>): Reward | undefined {
  const { reward } = node
  if (node.available && reward.kind === value.kind && (reward.kind === 'unit' ? reward.troop === value.troop : reward.id === value.id)) {
    return reward
  }
  for (const child of node.children) {
    const match = availableReward(child, value)
    if (match) return match
  }
}

function decode(value: unknown): Save {
  if (!object(value)) invalidSave()
  const { seed, points, race, lineDrawn, runId, revision } = value
  if (value.version !== version || typeof runId !== 'string' || !runId || !whole(revision, 0, Number.MAX_SAFE_INTEGER)
    || !whole(seed, 0, 0xffffffff) || !whole(points, 0, Number.MAX_SAFE_INTEGER) || typeof lineDrawn !== 'boolean'
    || (race !== 'humans' && race !== 'demons') || !Array.isArray(value.owned) || !Array.isArray(value.rewards)) invalidSave()

  const owned = Array.from(value.owned, settlement)
  const key = ({ col, row }: Settlement) => `${col},${row}`
  const captured = new Set(owned.map(key))
  const lastVictory = value.lastVictory === null ? null : settlement(value.lastVictory)
  const battle = value.battle === null ? null : settlement(value.battle)
  if (captured.size !== owned.length || (lastVictory
    ? !captured.has(key(lastVictory)) || !captured.has('0,0')
    : owned.length > 0) || (!owned.length && battle && key(battle) !== '0,0')) invalidSave()

  const rewards: Reward[] = []
  for (const savedReward of value.rewards) {
    if (!object(savedReward)) invalidSave()
    const reward = availableReward(upgradeTree(plans[race], rewards, upgradeCost), savedReward)
    if (!reward) invalidSave()
    rewards.push(reward)
  }
  return { version, runId, revision, seed, points, race, owned, lastVictory, battle, lineDrawn, rewards }
}

function readSave(value: unknown): Save | InvalidCampaignSave {
  try {
    return decode(value)
  } catch (error) {
    if (error instanceof InvalidCampaignSave) return error
    throw error
  }
}

function changedCampaign(): never {
  throw new CampaignConflict('Campaign progress changed in another tab or browser storage was cleared.')
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('swarmolish', 1)
    let blocked = false
    request.onupgradeneeded = () => { request.result.createObjectStore(storeName) }
    request.onblocked = () => {
      blocked = true
      reject(new Error('Another tab is blocking the campaign database.'))
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      if (blocked) db.close()
      else resolve(db)
    }
  })
}

function transaction<T>(db: IDBDatabase, update: (store: IDBObjectStore, record: IDBCursorWithValue | null) => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite', { durability: 'strict' })
    const store = tx.objectStore(storeName)
    const read = store.openCursor(slot)
    let failure: unknown
    let saved: T
    tx.oncomplete = () => resolve(saved)
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('The campaign transaction was aborted.'))
    read.onsuccess = () => {
      try {
        saved = update(store, read.result)
      } catch (error) {
        failure = error
        tx.abort()
      }
    }
  })
}

export async function openCampaign(seed: number) {
  const db = await openDatabase()
  const { initial, migratedLesson } = await transaction(db, (store, record) => {
    if (record) return { initial: readSave(record.value), migratedLesson: false }
    const first = newRun(freshCampaign(seed, legacyLineDrawn()))
    store.add(first, slot)
    return { initial: first, migratedLesson: first.lineDrawn }
  }).catch(error => {
    db.close()
    throw error
  })
  if (migratedLesson) {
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
      reset: (seed: number) => transaction(db, (store, record) => {
        if (!record || !(readSave(record.value) instanceof InvalidCampaignSave)) changedCampaign()
        store.put(resetRun(seed), slot)
      }).then(forgetScreen),
    }
  }

  const { runId } = initial
  let revision = initial.revision
  let pending = Promise.resolve()

  // Finish earlier writes in this tab before checking the revision shared by all tabs.
  function write(next: (revision: number) => Save): Promise<void> {
    const operation = pending.then(async () => {
      const updated = await transaction(db, (store, record) => {
        const current = record && readSave(record.value)
        if (!current || current instanceof InvalidCampaignSave
          || current.runId !== runId || current.revision !== revision) changedCampaign()
        const update = next(revision)
        store.put(update, slot)
        return update
      })
      revision = updated.revision
    })
    pending = operation.catch(() => {})
    return operation
  }

  const progress: CampaignProgress = initial
  predictScreen(progress)
  return {
    status: 'ready' as const,
    progress,
    save: (progress: CampaignProgress) => write(revision => {
      if (revision === Number.MAX_SAFE_INTEGER) throw new InvalidCampaignSave('The saved campaign has reached its revision limit.')
      return { ...progress, version, runId, revision: revision + 1 }
    }).then(() => predictScreen(progress)),
    reset: (seed: number) => write(() => resetRun(seed)).then(forgetScreen),
  }
}
