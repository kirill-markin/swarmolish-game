export const choiceKey = 'swarmolish.analytics'
export const playerKey = 'swarmolish.player'
export const automaticKey = 'swarmolish.analytics.auto'
export const permission = 'yes-v2'
const testKey = 'swarmolish.analytics.test'
export const pendingPrefix = 'swarmolish.analytics.pending.'

export function withTabStorage(action: (storage: Storage) => void) {
  try {
    action(sessionStorage)
  } catch (error) {
    if (!(error instanceof DOMException)) throw error
    console.warn('Cannot access pending game analytics in session storage.', error)
  }
}

export function pendingKeys(storage: Storage) {
  return Object.keys(storage).filter(key => key.startsWith(pendingPrefix))
}

export function testMode(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, mode: string | null) {
  if (mode === 'test') storage.setItem(testKey, '1')
  if (mode === 'normal') storage.removeItem(testKey)
  return storage.getItem(testKey) === '1'
}

export function sharingChoice(storage: Pick<Storage, 'getItem'>, requireConsent: boolean) {
  const choice = storage.getItem(choiceKey)
  if (choice === permission) return 'explicit'
  if (choice === 'yes') return requireConsent ? 'ask' : 'off'
  if (choice !== null) return 'off'
  if (requireConsent) return 'ask'
  // An old automatic ID has no permission for indefinite retention.
  if (storage.getItem(playerKey) && storage.getItem(automaticKey) !== 'v2') return 'off'
  return 'automatic'
}
