export const choiceKey = 'swarmolish.analytics'
export const playerKey = 'swarmolish.player'
export const automaticKey = 'swarmolish.analytics.auto'
export const permission = 'yes-v2'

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
