export const armyTitle = 'Army & Skills'
export const loadingArmy = 'Loading Army & Skills…'
export const recall = 'Recall'
export const recallEffect = 'Drag over your troops to recall them.'
export const recallAll = 'Recall All'
export const recallAllEffect = 'Instantly recall all your troops, even off screen. Keep your selected brush.'
export const moveToPoint = 'Move to Point'
export const moveToPointEffect = 'Choose a destination to change your wizard’s route. Hold Shift to add stops.'
export const reassign = 'Drag icon to reassign.'
export const emptySlot = 'Empty slot'
export const dropTool = 'Drop a tool here'

export function brushWidth(rows: number) {
  return rows === 1 ? '1\nrow' : `${rows}\nrows`
}

export function brushTooltip(rows: number) {
  return `Summon brush · ${brushWidth(rows).replace('\n', ' ')}`
}

export const changeBrushWidth = 'Change how many rows you draw. Tap once on the field for a single soldier.'

export function slotLabel(key: string) {
  return `Empty slot ${key}`
}

export function inspectLabel(name: string) {
  return `Inspect ${name}`
}

export function summonEffect(description: string, cooldown: number, recovery: number) {
  if (recovery) return `${description} Each death blocks one summon slot for ${recovery}s.`
  return cooldown ? `${description} ${cooldown}s summon cooldown.` : description
}

export function countdown(seconds: number) {
  return seconds + 's'
}

export function recoveryLabel(deployment: string, recovering: number, seconds: number) {
  return `${deployment} · ${recovering} recovering · Next in ${countdown(seconds)}`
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
