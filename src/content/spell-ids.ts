export const spellIds = {
  fireball: 81001, healing: 81002, shockWave: 81003, arrowStorm: 81004, giantsFist: 81005, iceWall: 81006,
  protectiveDome: 81007, tornado: 81008, earthquake: 81009, portal: 81010, resurrection: 81011, timeStop: 81012,
  armageddon: 81013, blackHole: 81014, cataclysm: 81015, moonfall: 81016,
} as const
export type Spell = keyof typeof spellIds
