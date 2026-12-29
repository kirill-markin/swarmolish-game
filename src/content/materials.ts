export const materialRecipes = ['wood', 'brick', 'stone'] as const
export type MaterialRecipe = typeof materialRecipes[number]

export const materialNames = { wood: 'Wood', brick: 'Stone', stone: 'Armored' } as const

declare const materialBrand: unique symbol
export type MaterialId = number & { readonly [materialBrand]: true }

type MaterialDefinition = Readonly<{
  id: number
  hpScale: number
  ignition: Readonly<{ pulseScale: number, damageScale: number }> | null
  art: MaterialRecipe
  resistance?: MaterialRecipe
}>
export type MaterialCombat = Pick<MaterialDefinition, 'resistance' | 'ignition'>

type Material = MaterialDefinition & { readonly id: MaterialId }
const materials = new Map<number, Material>()

export function registerMaterial(definition: MaterialDefinition): MaterialId {
  const { id, hpScale, ignition, art, resistance } = definition
  if (!Number.isInteger(id) || id <= 0 || id > 0xffffffff || materials.has(id)) {
    throw new RangeError(`Invalid or duplicate material ID ${id}`)
  }
  if (!materialRecipes.includes(art)) throw new RangeError(`Unknown art recipe ${art} for material ${id}`)
  if (resistance && !materialRecipes.includes(resistance)) throw new RangeError(`Unknown resistance recipe ${resistance} for material ${id}`)
  if (!positiveScale(hpScale)) throw new RangeError(`Invalid HP scale for material ${id}`)
  if (ignition !== null && (!positiveScale(ignition?.pulseScale) || !positiveScale(ignition?.damageScale))) {
    throw new RangeError(`Invalid ignition scales for material ${id}`)
  }
  const material = id as MaterialId
  materials.set(material, { ...definition, id: material, ignition: ignition && { ...ignition } })
  return material
}

function positiveScale(value: number): boolean {
  return Number.isFinite(value) && value > 0
}

export function materialFor(id: number): Material {
  const material = materials.get(id)
  if (!material) throw new RangeError(`Unknown material ID ${id}`)
  return material
}

// Keep these IDs permanent across edits to aliases, stats and art recipes.
export const materialId = {
  wood: registerMaterial({ id: 307, hpScale: 0.8, ignition: { pulseScale: 1, damageScale: 1 }, art: 'wood', resistance: 'wood' }),
  brick: registerMaterial({ id: 311, hpScale: 0.9, ignition: null, art: 'brick', resistance: 'brick' }),
  stone: registerMaterial({ id: 313, hpScale: 1, ignition: null, art: 'stone', resistance: 'stone' }),
} as const

type MaterialStep = readonly [from: number, id: MaterialId]
export type MaterialSchedule = readonly [MaterialStep, ...MaterialStep[]]

export function materialSchedule(...steps: MaterialSchedule): MaterialSchedule {
  if (steps[0]?.[0] !== 1) throw new RangeError('A material schedule must start at difficulty 1')
  let previous = 0
  for (const [from, id] of steps) {
    if (!Number.isSafeInteger(from) || from <= previous) {
      throw new RangeError(`Material schedule difficulties must increase, got ${from} after ${previous}`)
    }
    materialFor(id)
    previous = from
  }
  return steps
}

export function materialAt(schedule: MaterialSchedule, difficulty: number): MaterialId {
  const step = schedule.findLast(([from]) => from <= difficulty)
  if (!step) throw new RangeError(`No scheduled material at difficulty ${difficulty}`)
  return step[1]
}
