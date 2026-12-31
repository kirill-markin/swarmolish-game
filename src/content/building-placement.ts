import type { BuildingPlacement } from './buildings.ts'
import type { Race } from './races.ts'

export const buildingPlacement = {
  humans: {
    strongholds: {
      hut: [1723], manor: [3251], abbey: [1021], keep: [5189],
    },
    outposts: {
      bombard: [3511], watchtower: [2411], barracks: [4513], hospital: [5113],
      workshop: [5693], house: [1609], mill: [1327],
      stables: [3761],
    },
    fortifications: {
      rampart: [1619], gate: [1291],
    },
  },
  demons: {
    strongholds: {
      hut: [2273], manor: [4253], abbey: [2791], keep: [8231],
    },
    outposts: {
      bombard: [4441], watchtower: [3191], barracks: [4703],
      workshop: [6491], house: [3491], mill: [4799],
      menagerie: [6781], aviary: [5021], stables: [5573],
    },
    fortifications: {
      rampart: [1531], gate: [1091],
    },
  },
} as const satisfies Record<Race, BuildingPlacement>
