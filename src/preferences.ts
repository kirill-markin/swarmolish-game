const key = 'swarmolish.preferences'
export const preferences = { mute: false, volume: 100, numbers: true, effects: true }

export function restorePreferences() {
  try {
    const saved = localStorage.getItem(key)
    if (!saved) return
    const { mute, volume, numbers, effects } = JSON.parse(saved)
    if (typeof mute !== 'boolean' || typeof numbers !== 'boolean' || typeof effects !== 'boolean'
      || !Number.isInteger(volume) || volume < 0 || volume > 100) throw new Error('Invalid game settings')
    Object.assign(preferences, { mute, volume, numbers, effects })
  } catch (error) {
    console.warn('Cannot restore game settings.', error)
  }
}

export function savePreferences() {
  localStorage.setItem(key, JSON.stringify(preferences))
}
