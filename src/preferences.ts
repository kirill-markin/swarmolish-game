const key = 'swarmolish.preferences'
export const preferences = { volume: 75, ambience: 75, music: 30, numbers: true, effects: true }

function percent(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 100
}

export function restorePreferences() {
  try {
    const saved = localStorage.getItem(key)
    if (!saved) return
    const { mute, volume, ambience = volume, music, numbers, effects } = JSON.parse(saved)
    const legacy = music === undefined && typeof mute === 'boolean'
    if (typeof numbers !== 'boolean' || typeof effects !== 'boolean' || !percent(volume) || !percent(ambience)
      || !legacy && !percent(music)) throw new Error('Invalid game settings')
    const silent = legacy && (mute || !volume)
    Object.assign(preferences, { volume: silent ? 0 : volume, ambience: silent ? 0 : ambience,
      music: silent ? 0 : legacy ? preferences.music : music, numbers, effects })
  } catch (error) {
    console.warn('Cannot restore game settings.', error)
  }
}

export function savePreferences() {
  localStorage.setItem(key, JSON.stringify(preferences))
}
