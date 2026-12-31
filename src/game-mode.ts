export const gameModes = {
  campaign: { onboarding: true, raid: true, starterVillage: true },
  freePlay: { onboarding: false, raid: false, starterVillage: false },
} as const

export type GameMode = keyof typeof gameModes
export const defaultMode: GameMode = 'campaign'

export function isGameMode(value: unknown): value is GameMode {
  return typeof value === 'string' && Object.hasOwn(gameModes, value)
}
