export const choiceKey = 'swarmolish.analytics'
export const playerKey = 'swarmolish.player'
export const automaticKey = 'swarmolish.analytics.auto'
export const permission = 'yes-v2'

export function sharingChoice(storage: Pick<Storage, 'getItem'>, requireConsent: boolean) {
  const choice = storage.getItem(choiceKey)
  if (choice === permission) return 'share'
  if (choice === 'yes') return 'ask'
  if (choice !== null) return 'off'
  // The original US default created a player ID without recording a preference.
  if (requireConsent || (storage.getItem(playerKey) && storage.getItem(automaticKey) !== 'v2')) return 'ask'
  return 'automatic'
}
