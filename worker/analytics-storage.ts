// The production database uses the Workers Paid per-database limit.
const capacityBytes = 10_000_000_000

export function warnIfNearlyFull(sizeBytes: number) {
  if (sizeBytes >= capacityBytes * 0.8) {
    console.warn('Swarmolish analytics storage is at least 80% full. Review retained events before D1 stops accepting writes.',
      { sizeBytes, capacityBytes })
  }
}
