import { InvalidCampaignSave, UnsupportedCampaignSave } from './campaign-format.ts'
import type { campaignCodec, CampaignProgress } from './campaign-codec.ts'
import { armyUnit } from './content/army-slots.ts'
import { starterSlot } from './progression.ts'
import type { District, Header } from './live-save.ts'

const storeName = 'campaign'
type EncodedCampaign = ReturnType<typeof campaignCodec.encode>

export type CampaignTransaction = {
  clear(): void
  saveCampaign(value: EncodedCampaign): void
  saveStamp(stamp: string): void
  markImported(): void
  saveHeader(value: Header): void
  saveDistrict(id: number, district: District): void
  deleteDistrict(id: number): void
  readDistrict(id: number, receive: (data: District) => void): void
}

type Update<T> = (store: CampaignTransaction, record: { value: unknown } | null,
  stamp?: string, header?: Header, imported?: boolean) => T

// Tells the script in index.html what to paint before IndexedDB can be read. Never restore progress from it.
const nextScreenKey = 'swarmolish.next-screen.6'

export function predictScreen({ battle, lineDrawn, rewards, owned }: CampaignProgress): void {
  const opening = !owned.length && battle?.col === 0 && battle.row === 0
  const sheet = armyUnit(starterSlot(rewards)).race
  try {
    localStorage.setItem(nextScreenKey, !battle ? 'map' : opening ? (lineDrawn ? 'capital:' : 'lesson:') + sheet : 'battle')
  } catch (error) {
    console.warn('Cannot predict the next screen.', { error })
  }
}

export function forgetScreen(): void {
  try {
    localStorage.removeItem(nextScreenKey)
  } catch (error) {
    console.warn('Cannot clear the predicted screen.', { error })
  }
}

function openDatabase(): Promise<{ db: IDBDatabase, created: boolean }> {
  return new Promise((resolve, reject) => {
    // Older clients must not open the database and reset a save format they cannot read.
    const request = indexedDB.open('swarmolish', 6)
    let blocked = false, created = false
    request.onupgradeneeded = event => {
      created = true
      // Reset the pre-redesign campaign and its districts together, once per browser profile.
      if (event.oldVersion > 0 && event.oldVersion < 6) request.result.deleteObjectStore(storeName)
      if (event.oldVersion < 6) request.result.createObjectStore(storeName)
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
      else resolve({ db, created })
    }
  })
}

function campaignTransaction(store: IDBObjectStore, fail: (error: unknown) => void): CampaignTransaction {
  return {
    clear: () => store.clear(),
    saveCampaign: value => store.put(value, 'current'),
    saveStamp: stamp => store.put(stamp, 'stamp'),
    markImported: () => store.put(true, 'imported'),
    saveHeader: header => store.put(header, 'live'),
    saveDistrict: (id, district) => store.put(district, id),
    deleteDistrict: id => store.delete(id),
    readDistrict(id, receive) {
      const read: IDBRequest<District> = store.get(id)
      read.onsuccess = () => {
        if (!read.result) return fail(new InvalidCampaignSave('Missing saved district.'))
        try {
          receive(read.result)
        } catch (error) {
          fail(error)
        }
      }
    },
  }
}

export async function openStorage() {
  const { db, created } = await openDatabase()
  // The result may include district maps populated by queued reads. Await the entire transaction.
  function transaction<T>(key: 'load' | 'current' | 'stamp', update: Update<T>) {
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite', { durability: 'strict' })
      const store = tx.objectStore(storeName)
      const stamp = key === 'stamp' ? undefined : store.get('stamp')
      const header = key === 'load' ? store.get('live') : undefined
      const imported = key === 'load' ? store.get('imported') : undefined
      const read = store.openCursor(key === 'load' ? 'current' : key)
      let failure: unknown
      let saved: T
      function fail(error: unknown) {
        failure = error
        tx.abort()
      }
      tx.oncomplete = () => resolve(saved)
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('The campaign transaction was aborted.'))
      read.onsuccess = () => {
        try {
          saved = update(campaignTransaction(store, fail), read.result, stamp?.result, header?.result, imported?.result)
        } catch (error) {
          fail(error)
        }
      }
    })
  }
  return { transaction, created, close: () => db.close() }
}
