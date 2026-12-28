import { ground, validateLandscapeGround, type Ground, type LandscapeGround, type grounds } from './ground.ts'
import type { Race } from './races.ts'

declare const biomeBrand: unique symbol
export type Biome = number & { readonly [biomeBrand]: true }

type LandmarkRecipe = 'hill' | 'lake' | 'channel' | 'mountain' | 'ravine'
type Sketch = Readonly<Record<(typeof grounds)[Ground]['sketch'] | 'road', number> & { edge: string }>

type BiomeDefinition = Readonly<{
  id: number
  name: string
  occupant: Race
  heatAbove: number
  placeNames: Readonly<{ roots: readonly string[], endings: readonly string[] }>
  landscape: Readonly<LandscapeGround & {
    landmarks: readonly [LandmarkRecipe, LandmarkRecipe, LandmarkRecipe, LandmarkRecipe]
    groveCover: number
  }>
  sketch: Sketch
  battleArt: Readonly<{
    field: 'meadow' | 'cinders'
    relief: 'sandstone' | 'basalt'
    liquid: 'water' | 'lava'
    obstacle: 'oak' | 'needle'
  }>
  atlas: Readonly<{
    surface: 'meadow' | 'cinders'
    scenery: 'pine' | 'spire'
    lavaAbove?: number
  }>
}>

export type BiomeProfile = BiomeDefinition & Readonly<{ id: Biome }>

const endings = ['ford', 'vale', 'watch', 'fall', 'moor', 'rock', 'gate', 'crest', 'hold', 'reach', 'mere', 'ridge', 'spire', 'wick']
const biomes = new Map<number, BiomeProfile>()

export function registerBiome(profile: BiomeDefinition): Biome {
  if (!Number.isSafeInteger(profile.id) || profile.id <= 0 || profile.id > 0xffffffff || biomes.has(profile.id)) {
    throw new RangeError(`Invalid or duplicate biome ID ${profile.id}`)
  }
  if (Number.isNaN(profile.heatAbove) || [...biomes.values()].some(other => other.heatAbove === profile.heatAbove)) {
    throw new RangeError(`Invalid or duplicate climate boundary ${profile.heatAbove} for biome ${profile.id}`)
  }
  validateLandscapeGround(profile.landscape, profile.id)
  const id = profile.id as Biome
  biomes.set(id, { ...profile, id })
  return id
}

export function biomeFor(id: number): BiomeProfile {
  const profile = biomes.get(id)
  if (!profile) throw new RangeError(`Unknown biome ID ${id}`)
  return profile
}

export function climateBands(): readonly BiomeProfile[] {
  return [...biomes.values()].sort((a, b) => a.heatAbove - b.heatAbove)
}

// Keep IDs stable across edits to names, climate bands and terrain recipes.
const grassland = registerBiome({
  id: 211, name: 'Grassland', occupant: 'humans', heatAbove: -Infinity,
  placeNames: {
    roots: ['Oak', 'Willow', 'Green', 'Briar', 'Wolf', 'Gold', 'Thorn', 'Moss', 'Pine', 'Fox', 'Silver', 'Raven', 'Elm', 'Stone'],
    endings,
  },
  landscape: {
    lowland: ground.grass, liquid: ground.water, wooded: ground.tree,
    landmarks: ['hill', 'lake', 'mountain', 'ravine'], groveCover: .63,
  },
  sketch: {
    lowland: 0x8abc4e, high: 0xb8d25e, slope: 0xa3c656, cliff: 0x8e5541, ravine: 0x382735,
    liquid: 0x227799, mountain: 0x967064, wooded: 0x3f7440, road: 0xdcae62, edge: '#173938',
  },
  battleArt: { field: 'meadow', relief: 'sandstone', liquid: 'water', obstacle: 'oak' },
  atlas: { surface: 'meadow', scenery: 'pine' },
})

const inferno = registerBiome({
  id: 223, name: 'Inferno', occupant: 'demons', heatAbove: 0,
  placeNames: {
    roots: ['Ash', 'Grim', 'Scorch', 'Dusk', 'Black', 'Ember', 'Cinder', 'Fang', 'Doom', 'Flame', 'Iron', 'Blood', 'Night', 'Coal'],
    endings,
  },
  landscape: {
    lowland: ground.ash, liquid: ground.lava, wooded: ground.needle,
    landmarks: ['hill', 'channel', 'mountain', 'ravine'], groveCover: .63,
  },
  sketch: {
    lowland: 0x80464b, high: 0xb55340, slope: 0x9b4d46, cliff: 0x442941, ravine: 0x211c30,
    liquid: 0xff6d12, mountain: 0x4f3a52, wooded: 0x392038, road: 0xd3956a, edge: '#231727',
  },
  battleArt: { field: 'cinders', relief: 'basalt', liquid: 'lava', obstacle: 'needle' },
  atlas: { surface: 'cinders', scenery: 'spire', lavaAbove: .32 },
})

export const biomeId = { grassland, inferno } as const
