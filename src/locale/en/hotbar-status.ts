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
