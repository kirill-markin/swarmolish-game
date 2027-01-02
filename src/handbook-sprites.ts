import type { Race } from './content/races.ts'
import demons from './generated/demons-civilian-close.webp.ts'
import humans from './generated/humans-civilian-close.webp.ts'
import basalt from './generated/terrain-basalt-0-4.webp.ts'
import oak from './generated/terrain-oak-0-4.webp.ts'
import pine from './generated/terrain-pine-0-4.webp.ts'
import sculpture from './generated/terrain-sculpture-0-4.webp.ts'
import type { GroveKind } from './rendering/landscape.ts'
import { residentPose } from './rendering/residents.ts'
import { unitViews } from './rendering/unit-sheet.ts'

export async function residentCrop(race: Race) {
  const { default: frames } = race === 'humans'
    ? await import('./generated/humans-civilian-close.json')
    : await import('./generated/demons-civilian-close.json')
  const southeast = 1
  const start = (residentPose.carry * unitViews + southeast) * 6
  const [u, v, left, top, right, bottom] = frames.slice(start, start + 6)
  return { x: 0, y: 0, u, v, w: right - left, h: bottom - top, url: { humans, demons }[race] }
}

export async function groveCrop(species: GroveKind, variant: number) {
  const { default: bounds } = await import('./generated/handbook-groves.json')
  const frame = bounds[species][variant]
  if (!frame) throw new RangeError(`Missing ${species} variant ${variant} in the handbook`)
  const [u, v, w, h] = frame
  return { x: 0, y: 0, u, v, w, h, url: { oak, pine, basalt, sculpture }[species] }
}
