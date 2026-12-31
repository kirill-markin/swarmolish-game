export const role = {
  peasant: 1,
  shieldbearer: 2,
  archer: 3,
  medic: 4,
  knight: 5,
  ram: 6,
  catapult: 7,
  judge: 8,
  imp: 9,
  spinecaster: 10,
  hellhound: 11,
  crusher: 12,
  harpy: 13,
  demolition: 14,
  maw: 15,
  lord: 16,
} as const

export type CombatRole = typeof role[keyof typeof role]
