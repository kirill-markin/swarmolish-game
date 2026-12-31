// Four walking poses per cycle. The first and third plant a foot.
export const footfallPhase = 6

export function colossusStep(before: number, after: number): boolean {
  return before >= 0 && after >= 0 && (before < footfallPhase) !== (after < footfallPhase)
}
