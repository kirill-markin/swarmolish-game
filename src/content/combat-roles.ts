export const role = {
  infantry: 1,
  archer: 2,
  peasant: 3,
  warden: 4,
  longbow: 5,
  pavise: 6,
  arbalist: 7,
  lancer: 8,
  bell: 9,
  cinderblade: 10,
  ashbow: 11,
  mauler: 12,
  spinecaster: 13,
  breaker: 14,
  spitter: 15,
  jackal: 16,
  maw: 17,
} as const

export type CombatRole = typeof role[keyof typeof role]
