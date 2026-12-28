import { defaultPlayerColor, type PlayerColor } from './content/player-color.ts'
import type { Race } from './content/races.ts'
import { unit } from './content/units.ts'
import { latestLayout, type CampaignLayout, type Location } from './generation/campaign-base.ts'
import { clearLegacyLesson, legacyLineDrawn } from './lesson.ts'
import { plans, siegeRecruit, upgradeCost, upgradeTree, type Reward, type Rewards, type TreeNode } from './progression.ts'

type Settlement = Pick<Location, 'col' | 'row'>
export type CampaignProgress = Readonly<{
  seed: number
  layout: CampaignLayout
  points: number
  rewards: Rewards
  race: Race | null
  playerColor: PlayerColor
  owned: readonly Settlement[]
  lastVictory: Settlement | null
  battle: Settlement | null
  lineDrawn: boolean
}>

const version = 3
const legacyArcher = 1
const storeName = 'campaign'
const slot = 'current'
type Save = CampaignProgress & { version: typeof version, runId: string, revision: number }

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
export class InvalidCampaignSave extends Error {}

export function freshCampaign(seed: number, lineDrawn: boolean): CampaignProgress {
  return {
    seed, layout: latestLayout, points: 0, rewards: [], race: null, playerColor: defaultPlayerColor,
    owned: [], lastVictory: null, battle: { col: 0, row: 0 }, lineDrawn,
  }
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

function playerColor(value: unknown): PlayerColor {
  if (value === undefined) return defaultPlayerColor
  if (typeof value !== 'string' || value.length !== 7 || !/^#[0-9a-f]{6}$/i.test(value)) invalidSave()
  return value as PlayerColor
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

export function decodeCampaignSave(value: unknown): Save {
  if (!object(value)) invalidSave()
  const { seed, points, race, lineDrawn, runId, revision } = value
  const legacy = value.version === 1
  const layout = legacy || value.version === 2 ? 1 : value.layout
  if ((!legacy && value.version !== 2 && value.version !== version) || (layout !== 1 && layout !== latestLayout) || typeof runId !== 'string' || !runId || !whole(revision, 0, Number.MAX_SAFE_INTEGER)
    || !whole(seed, 0, 0xffffffff) || !whole(points, 0, Number.MAX_SAFE_INTEGER) || typeof lineDrawn !== 'boolean'
    || (race !== 'humans' && race !== 'demons' && (legacy || race !== null))
    || !Array.isArray(value.owned) || !Array.isArray(value.rewards)) invalidSave()

  const owned = Array.from(value.owned, settlement)
  const key = ({ col, row }: Settlement) => `${col},${row}`
  const captured = new Set(owned.map(key))
  const lastVictory = value.lastVictory === null ? null : settlement(value.lastVictory)
  const battle = value.battle === null ? null : settlement(value.battle)
  const capitalBattle = battle !== null && key(battle) === '0,0'
  if (captured.size !== owned.length || (lastVictory
    ? !captured.has(key(lastVictory)) || !captured.has('0,0')
    : owned.length > 0) || (!owned.length && battle && !capitalBattle)) invalidSave()

  const opening = !owned.length && !points && !value.rewards.length && capitalBattle
  if (race === null && !opening) invalidSave()

  const rewards: Reward[] = []
  for (const savedReward of value.rewards) {
    if (!race || !object(savedReward)) invalidSave()
    let candidate = savedReward
    if (legacy && savedReward.kind === 'unit') {
      if (savedReward.troop !== legacyArcher || rewards.length) invalidSave()
      // Spend the extra opening point on the prerequisite of an already purchased Archer.
      rewards.push({ kind: 'unit', troop: unit.infantry })
      candidate = { kind: 'unit', troop: unit.archer }
    }
    // A milestone recruit can precede its purchase prerequisite in older campaigns.
    const earned = candidate.kind === 'unit' && candidate.troop === unit.engineer ? siegeRecruit(owned.length, rewards) : undefined
    const reward = earned ?? availableReward(upgradeTree(plans[race], rewards, upgradeCost), candidate)
    if (!reward) invalidSave()
    rewards.push(reward)
  }
  const earned = siegeRecruit(owned.length, rewards)
  return {
    version, runId, revision, seed, layout,
    points: legacy && captured.has('0,0') && !rewards.length ? Math.min(Number.MAX_SAFE_INTEGER, points + upgradeCost) : points,
    // V1 initialized Humans at the capital before the player took any action.
    race: legacy && race === 'humans' && revision === 0 && opening && !lineDrawn ? null : race,
    playerColor: playerColor(value.playerColor), owned, lastVictory, battle, lineDrawn, rewards: earned ? [...rewards, earned] : rewards,
  }
}

function readSave(value: unknown): Save | InvalidCampaignSave {
  try {
    return decodeCampaignSave(value)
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
    // Older clients must not open the database and reset a save format they cannot read.
    const request = indexedDB.open('swarmolish', version)
    let blocked = false
    request.onupgradeneeded = event => {
      if (event.oldVersion === 0) request.result.createObjectStore(storeName)
    }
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
    if (record) {
      const initial = readSave(record.value)
      if (!(initial instanceof InvalidCampaignSave)
        && (record.value.version !== version || record.value.rewards.length !== initial.rewards.length)) record.update(initial)
      return { initial, migratedLesson: false }
    }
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
