// These IDs identify cells in battle checkpoints. Keep them independent of movement and art.
export const ground = {
  grass: 101, ash: 107, high: 113, slope: 127, cliff: 131, ravine: 137,
  water: 139, lava: 149, mountain: 151, tree: 157, needle: 163,
} as const

export type Ground = typeof ground[keyof typeof ground]
const low = 1, high = 2
export const bothElevations = low | high

type SketchSurface = 'lowland' | 'high' | 'slope' | 'cliff' | 'ravine' | 'liquid' | 'mountain' | 'wooded'
type GroundSpec = Readonly<{ elevations: number, sketch: SketchSurface, brushHint?: string }>

const definitions = {
  [ground.grass]: { elevations: low, sketch: 'lowland' },
  [ground.ash]: { elevations: low, sketch: 'lowland' },
  [ground.high]: { elevations: high, sketch: 'high' },
  [ground.slope]: { elevations: bothElevations, sketch: 'slope' },
  [ground.cliff]: { elevations: 0, sketch: 'cliff' },
  [ground.ravine]: { elevations: 0, sketch: 'ravine' },
  [ground.water]: { elevations: 0, sketch: 'liquid', brushHint: 'Draw on land' },
  [ground.lava]: { elevations: 0, sketch: 'liquid', brushHint: 'Avoid lava' },
  [ground.mountain]: { elevations: 0, sketch: 'mountain' },
  [ground.tree]: { elevations: 0, sketch: 'wooded' },
  [ground.needle]: { elevations: 0, sketch: 'wooded' },
} as const satisfies Readonly<Record<Ground, GroundSpec>>

export const grounds: Readonly<Record<Ground, GroundSpec>> = definitions

const landscapeElevations = { lowland: low, liquid: 0, wooded: 0 } as const
type LandscapeRole = keyof typeof landscapeElevations

export type LandscapeGround = {
  readonly [Role in LandscapeRole]: {
    [Id in Ground]: (typeof definitions)[Id] extends { sketch: Role, elevations: (typeof landscapeElevations)[Role] }
      ? Id : never
  }[Ground]
}

export function validateLandscapeGround(landscape: LandscapeGround, biome: number): void {
  for (const role of Object.keys(landscapeElevations) as LandscapeRole[]) {
    const id = landscape[role]
    const spec = grounds[id]
    if (typeof id !== 'number' || spec?.sketch !== role || spec.elevations !== landscapeElevations[role]) {
      throw new RangeError(`Biome ${biome} uses incompatible ground ID ${id} for ${role}`)
    }
  }
}
