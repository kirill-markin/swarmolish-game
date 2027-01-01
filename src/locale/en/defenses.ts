export const drawOutside = 'Draw outside'
export const drawBy = (name: string, protectedSite = false) => name + (protectedSite ? ' · Draw outside' : ' · Draw nearby')

export function reserveStatus(building: string, name: string, bucket: number | undefined, count: number) {
  const state = bucket === undefined ? 'idle' : bucket === -1 ? 'exit blocked'
    : bucket === -2 ? 'at capacity' : `${bucket}s left`
  return `${building} · ${name} · ${state}` + (count ? ` · ${count} deployed` : '')
}
