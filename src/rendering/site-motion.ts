import type { SiteRecipe } from '../content/building-art.ts'
import type { MaterialRecipe } from '../content/materials.ts'
import type { Race } from '../content/races.ts'

type Detail = 'vortex' | 'pupil' | 'boil' | 'banner' | 'fire' | 'gear'
export type SiteMotion = {
  detail: Detail, x: number, y: number, u: number, v: number, w: number, h: number,
  frames: number, ticks: number, material?: MaterialRecipe,
}

// Align the animated crop with the registered drawing, in native site pixels.
// Each faction has two eight-frame strips per row between the civilian and city tiles.
function strip(slot: number, detail: Detail, x: number, y: number, w: number, h: number, frames: number, ticks: number): SiteMotion {
  return { detail, x, y, w, h, frames, ticks, u: 2592 + slot % 2 * 336, v: 1520 + Math.floor(slot / 2) * 40 }
}

const banner = (slot: number, x: number, y: number, w: number) => strip(slot, 'banner', x, y, w, 16, 8, 3)
const flags = (slot: number, x: number, y: number, w: number): SiteMotion[] => [
  { ...banner(slot, x, y, w), material: 'wood' },
  { ...banner(slot + 1, x, y, w), material: 'stone' },
]
const fire = (slot: number, x: number, y: number, size: number) =>
  strip(slot, 'fire', x - size / 2, y - size, size, size, 8, 2)
const coals = (slot: number, x: number, y: number) => strip(slot, 'fire', x - 6, y - 10, 12, 12, 8, 3)

export const siteMotion: Record<Race, Partial<Record<SiteRecipe | 'keep', SiteMotion[]>>> = {
  humans: {
    keep: [
      ...flags(0, 79, 5, 30),
      { ...fire(2, 35, 96, 14), material: 'wood' }, { ...fire(3, 70, 105, 14), material: 'wood' },
      { ...fire(15, 35, 96, 14), material: 'stone' }, { ...fire(16, 70, 105, 14), material: 'stone' },
    ],
    manor: flags(4, 73, 18, 27),
    mill: [banner(6, 74, 16, 27)],
    watchtower: flags(7, 74, 5, 23),
    barracks: flags(9, 103, 37, 26),
    bakery: [coals(11, 51, 57)],
    smithy: [coals(12, 25, 53)],
    workshop: [
      { ...strip(13, 'gear', 43, 87, 14, 14, 8, 4), material: 'wood' },
      { ...strip(14, 'gear', 46, 87, 14, 14, 8, 4), material: 'stone' },
    ],
  },
  demons: {
    keep: [
      { ...strip(0, 'vortex', 53, 53, 40, 40, 16, 2), material: 'wood' },
      { ...strip(2, 'vortex', 53, 53, 40, 40, 16, 2), material: 'stone' },
      fire(4, 45, 93, 18), fire(5, 89, 102, 20),
    ],
    mill: [strip(6, 'boil', 55, 55, 36, 24, 16, 2)],
    watchtower: [
      { ...strip(8, 'pupil', 61, 21, 22, 22, 16, 5), material: 'wood' },
      { ...strip(10, 'pupil', 60, 21, 22, 22, 16, 5), material: 'stone' },
    ],
    hut: [fire(12, 75, 67, 28)],
    manor: [banner(13, 87, 25, 30), fire(14, 58, 47, 20), fire(15, 73, 43, 20)],
    abbey: [fire(16, 94, 58, 16)],
    barracks: [
      { ...banner(17, 59, 45, 29), material: 'wood' },
      { ...banner(26, 63, 45, 26), material: 'stone' },
      fire(18, 43, 109, 10), fire(19, 82, 122, 12),
    ],
    workshop: [fire(20, 72, 58, 22), coals(21, 54, 105)],
    bakery: [coals(22, 27, 53)],
    smithy: [coals(23, 36, 56)],
    chapel: [fire(24, 36, 21, 18)],
    bombard: [fire(25, 102, 100, 10)],
  },
}
