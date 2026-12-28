import { bombard } from './bombard.ts'

// Each volley picks up to `shots` different troops within range of the center.
export type Garrison = Readonly<{ shots: number, reloadTicks: number, range: number }>
export const materials = {
  wood: { hpScale: 0.8, burnPulseScale: 1, burnDamageScale: 1 },
  brick: { hpScale: 0.9, burnPulseScale: 1 / 3, burnDamageScale: 1 / 4 },
  stone: { hpScale: 1, burnPulseScale: 1 / 6, burnDamageScale: 1 / 8 },
} as const
export type Material = keyof typeof materials

type MaterialSchedule = Readonly<{
  material: Material // Default for levels recorded without an explicit material.
  brickFrom?: number
  stoneFrom?: number
}>

export function materialAt({ brickFrom, stoneFrom }: MaterialSchedule, difficulty: number): Material {
  if (stoneFrom !== undefined && difficulty >= stoneFrom) return 'stone'
  if (brickFrom !== undefined && difficulty >= brickFrom) return 'brick'
  return 'wood'
}

type Spec = Readonly<{
  radius: number
  height: number // Logical pixels from the ground to the roof, where arrows start and bars sit.
  garrison: Garrison
}> & MaterialSchedule

// One arrow drops an unshielded infantry soldier or archer.
export const bolt = { damage: 48, flightTicks: 12, hitRadius: 8 } as const

export const strongholds = {
  hut: { radius: 28, height: 50, durability: 0.347, material: 'wood', garrison: { shots: 1, reloadTicks: 45, range: 120 } },
  manor: { radius: 40, height: 80, durability: 0.8, material: 'wood', brickFrom: 5, stoneFrom: 13, garrison: { shots: 3, reloadTicks: 36, range: 150 } },
  abbey: { radius: 42, height: 100, durability: 0.9, material: 'stone', brickFrom: 5, stoneFrom: 10, garrison: { shots: 3, reloadTicks: 32, range: 155 } },
  keep: { radius: 43, height: 115, durability: 1, material: 'stone', stoneFrom: 5, garrison: { shots: 6, reloadTicks: 30, range: 175 } },
} as const satisfies Record<string, Spec & { durability: number }>
export type Stronghold = keyof typeof strongholds

export const outposts = {
  bombard: { radius: bombard.radius, height: 72, maxHp: bombard.maxHp, material: 'stone', brickFrom: 4, stoneFrom: 10, garrison: { shots: 1, reloadTicks: 30, range: 110 } },
  watchtower: { radius: 20, height: 98, maxHp: 1280, material: 'stone', brickFrom: 5, stoneFrom: 10, garrison: { shots: 2, reloadTicks: 24, range: 185 } },
  barracks: { radius: 30, height: 62, maxHp: 1520, material: 'wood', brickFrom: 12, garrison: { shots: 1, reloadTicks: 28, range: 130 } },
  hospital: { radius: 30, height: 62, maxHp: 1280, material: 'wood', brickFrom: 12, garrison: { shots: 1, reloadTicks: 30, range: 120 } },
  workshop: { radius: 30, height: 62, maxHp: 1280, material: 'wood', brickFrom: 14, garrison: { shots: 1, reloadTicks: 30, range: 120 } },
  arsenal: { radius: 30, height: 68, maxHp: 1680, material: 'stone', brickFrom: 10, stoneFrom: 15, garrison: { shots: 2, reloadTicks: 28, range: 140 } },
  house: { radius: 25, height: 54, maxHp: 640, material: 'wood', garrison: { shots: 1, reloadTicks: 50, range: 105 } },
  mill: { radius: 22, height: 66, maxHp: 800, material: 'wood', brickFrom: 15, garrison: { shots: 1, reloadTicks: 50, range: 105 } },
} as const satisfies Record<string, Spec & { maxHp: number }>
export type Outpost = Exclude<keyof typeof outposts, 'bombard'>

export const fortifications = {
  rampart: { material: 'stone', brickFrom: 5, stoneFrom: 10, height: 24, garrison: { shots: 1, reloadTicks: 75, range: 115 } },
  gate: { material: 'stone', brickFrom: 7, stoneFrom: 15 },
} as const satisfies { rampart: MaterialSchedule & { height: number, garrison: Garrison }, gate: MaterialSchedule }
export type Fortification = keyof typeof fortifications
export const rampartHeight = fortifications.rampart.height
