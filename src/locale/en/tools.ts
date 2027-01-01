export const armyTitle = 'Army & Skills'
export const loadingArmy = 'Loading Army & Skills…'
export const legendarySpells = 'Legendary spells'
export const recall = 'Recall'
export const recallEffect = 'Drag over your troops to recall them.'
export const recallAll = 'Recall All'
export const recallAllEffect = 'Instantly recall all your troops, even off screen. Keep your selected brush.'
export const reassign = 'Drag icon to reassign.'
export const emptySlot = 'Empty slot'

export function slotLabel(key: string) {
  return `Empty slot ${key}`
}

export function dropTool(key: string) {
  return `Empty slot (${key}) · Drop a tool here`
}

export function inspectLabel(name: string) {
  return `Inspect ${name}`
}

export function summonEffect(description: string, cooldown: number) {
  return cooldown ? `${description} ${cooldown}s summon cooldown.` : description
}

export function countdown(seconds: number) {
  return seconds + 's'
}

export function readinessLabel(seconds: number, active: boolean, capacity: string | undefined) {
  if (!seconds) return capacity || 'Ready'
  return (capacity ? capacity + ' · ' : active ? 'Active · ' : '') + countdown(seconds)
}

export function atLimit(status: string) {
  return status + ' · Limit reached'
}

export function coolingDown(status: string) {
  return `${status} to ready`
}
