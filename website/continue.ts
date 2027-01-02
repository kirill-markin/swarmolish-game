import { playNow, resume } from '../src/locale/en/landing.ts'

// Inspect the key only. The game owns creation, migration and restoration.
function hasCampaign(): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('swarmolish')
    request.onupgradeneeded = () => {
      request.transaction!.abort()
      resolve(false)
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        if (db.version < 6 || !db.objectStoreNames.contains('campaign')) return resolve(false)
        const key = db.transaction('campaign').objectStore('campaign').getKey('current')
        key.onsuccess = () => resolve(key.result !== undefined)
        key.onerror = () => reject(key.error)
      } finally {
        db.close()
      }
    }
  })
}

async function labelPlayButtons() {
  const buttons = document.querySelectorAll('[data-play]')
  if (!buttons.length) return
  const label = await hasCampaign() ? resume : playNow
  for (const button of buttons) button.textContent = label
}

window.addEventListener('pageshow', () => {
  labelPlayButtons().catch(error => console.warn('Cannot check for an existing campaign.', error))
})
