import type { CivilianSite } from './building-art.ts'
import { reserveTicks } from './battle-rules.ts'
import type { BuildingDefinition } from './buildings.ts'
import { bombard } from './bombard.ts'
import { materialId } from './materials.ts'
import type { Race } from './races.ts'

const { wood, brick, stone } = materialId
export const supportRange = 210
export { reserveTicks }

function civilian(contentId: number, art: CivilianSite, name: string, height: number) {
  return { contentId, art, name, height, radius: 22, maxHp: 96, legacyMaterial: wood,
    materialSchedule: [[1, wood]], civilian: true } as const
}

// Keep definitions and IDs here after removing them from placement. Recorded battles still use them.
export const buildingDefinitions = {
  humans: [
    civilian(7463, 'market', 'Cloth market', 42), civilian(7499, 'inn', 'Roadside inn', 51),
    civilian(7537, 'bakery', 'Bakehouse', 48), civilian(7573, 'granary', 'Granary', 42),
    civilian(7621, 'smithy', 'Smithy', 49), civilian(7669, 'chapel', 'Wayside chapel', 54),
    civilian(7723, 'cottage', 'Thatched cottage', 36), civilian(7759, 'lodge', 'Timber lodge', 44),
    { contentId: 1723, name: 'Hut', art: 'hut', radius: 28, height: 50, durability: 0.347, legacyMaterial: wood,
      materialSchedule: [[1, wood]], garrison: { shots: 1, reloadTicks: 45, range: 120 } },
    { contentId: 3251, tactic: 'volley', name: 'Manor', art: 'manor', radius: 40, height: 80, durability: 0.8, legacyMaterial: wood,
      materialSchedule: [[1, wood], [5, brick], [13, stone]], garrison: { shots: 3, reloadTicks: 36, range: 150 } },
    { contentId: 1021, tactic: 'ward', name: 'Abbey', art: 'abbey', radius: 42, height: 100, durability: 0.9, legacyMaterial: stone,
      materialSchedule: [[1, wood], [5, brick], [10, stone]], garrison: { shots: 3, reloadTicks: 32, range: 155 } },
    { contentId: 5189, name: 'Castle', art: 'keep', radius: 43, height: 115, durability: 1, legacyMaterial: stone,
      materialSchedule: [[1, wood], [5, stone]], garrison: { shots: 6, reloadTicks: 30, range: 175 } },
    { contentId: 3511, name: 'Bombard tower', art: 'bombard', bombard, radius: bombard.radius, height: 72, maxHp: bombard.maxHp, legacyMaterial: stone,
      materialSchedule: [[1, wood], [4, brick], [10, stone]], garrison: { shots: 1, reloadTicks: 30, range: 110 } },
    {
      contentId: 2411, name: 'Watchtower', art: 'watchtower', countsAs: 'watchtower', radius: 20, height: 98, maxHp: 1280, legacyMaterial: stone,
      materialSchedule: [[1, wood], [5, brick], [10, stone]], garrison: { shots: 2, reloadTicks: 24, range: 185 },
      recruit: { ticks: 240, ranks: [{ from: 11, unitId: 15602 }, { from: 17, unitId: 22558 }, { from: 24, unitId: 51580 }] },
    },
    {
      contentId: 4513, name: 'Barracks', art: 'barracks', radius: 30, height: 62, maxHp: 1520, legacyMaterial: wood,
      materialSchedule: [[1, wood], [12, brick]], garrison: { shots: 1, reloadTicks: 28, range: 130 },
      recruit: { ticks: reserveTicks, standingReserve: true, ranks: [{ from: 8, unitId: 10863 }, { from: 13, unitId: 25633 }, { from: 20, unitId: 34883 }] },
      support: { kind: 'attack', range: supportRange, scale: 1.25 },
    },
    {
      contentId: 5113, name: 'Hospital', art: 'hospital', guardBuffer: 70, radius: 30, height: 62, maxHp: 1280, legacyMaterial: wood,
      materialSchedule: [[1, wood], [12, brick]], garrison: { shots: 1, reloadTicks: 30, range: 120 },
      recruit: { ticks: 300, ranks: [{ from: 7, unitId: 61883 }] },
      support: { kind: 'heal', range: supportRange, amount: 64 },
    },
    {
      contentId: 5693, name: 'Workshop', art: 'workshop', radius: 30, height: 62, maxHp: 1280, legacyMaterial: wood,
      materialSchedule: [[1, wood], [14, brick]], garrison: { shots: 1, reloadTicks: 30, range: 120 },
      recruit: { ticks: 270, ranks: [{ from: 9, unitId: 12834 }] },
      support: { kind: 'repair', range: supportRange, fraction: 0.03, maxPerPulse: 80 },
    },
    {
      contentId: 2909, tactic: 'charge', name: 'Arsenal', art: 'arsenal', radius: 30, height: 68, maxHp: 1680, legacyMaterial: stone,
      materialSchedule: [[1, wood], [10, brick], [15, stone]], garrison: { shots: 2, reloadTicks: 28, range: 140 },
      support: { kind: 'recovery', range: supportRange, ticks: 10 },
    },
    {
      contentId: 1609, name: 'Village house', art: 'house', countsAs: 'house', radius: 25, height: 54, maxHp: 640, legacyMaterial: wood,
      materialSchedule: [[1, wood]], garrison: { shots: 1, reloadTicks: 50, range: 105 },
      recruit: { ticks: 270, ranks: [{ from: 6, unitId: 44593 }] },
    },
    {
      contentId: 1327, tactic: 'gust', name: 'Windmill', art: 'mill', countsAs: 'house', plot: true, radius: 22, height: 66, maxHp: 800, legacyMaterial: wood,
      materialSchedule: [[1, wood], [15, brick]], garrison: { shots: 1, reloadTicks: 50, range: 105 },
      recruit: { ticks: 210, ranks: [{ from: 6, unitId: 44593 }] },
    },
    {
      contentId: 5393, name: 'Bell foundry', art: 'menagerie', countsAs: 'menagerie', radius: 42, height: 100, maxHp: 2160, legacyMaterial: stone,
      materialSchedule: [[1, wood], [22, stone]], garrison: { shots: 3, reloadTicks: 36, range: 145 },
      recruit: { ticks: 900, ranks: [{ from: 22, unitId: 23455 }] }, placementOdds: 6,
    },
    {
      contentId: 7919, name: 'Kite loft', art: 'aviary', countsAs: 'aviary', radius: 30, height: 68, maxHp: 1400, legacyMaterial: wood,
      materialSchedule: [[1, wood], [18, brick]], garrison: { shots: 2, reloadTicks: 36, range: 140 },
      recruit: { ticks: 450, ranks: [{ from: 16, unitId: 63995 }] }, placementOdds: 3,
    },
    {
      contentId: 3761, name: 'Reed stables', art: 'stables', countsAs: 'stables', radius: 30, height: 62, maxHp: 1200, legacyMaterial: wood,
      materialSchedule: [[1, wood], [16, brick]], garrison: { shots: 1, reloadTicks: 38, range: 125 },
      recruit: { ticks: 330, ranks: [{ from: 12, unitId: 27681 }] }, placementOdds: 2,
    },
    { contentId: 1619, name: 'Rampart', art: 'rampart', legacyMaterial: stone, materialSchedule: [[1, wood], [5, brick], [10, stone]], height: 24, garrison: { shots: 1, reloadTicks: 75, range: 115 } },
    { contentId: 1291, name: 'Gate', art: 'gate', legacyMaterial: stone, materialSchedule: [[1, wood], [7, brick], [15, stone]] },
  ],
  demons: [
    civilian(8461, 'market', 'Ember bazaar', 42), civilian(8501, 'inn', 'Horn tavern', 51),
    civilian(8537, 'bakery', 'Cinder oven', 48), civilian(8597, 'granary', 'Ash store', 42),
    civilian(8623, 'smithy', 'Coal smithy', 49), civilian(8663, 'chapel', 'Flame temple', 54),
    civilian(8713, 'cottage', 'Ash cottage', 36), civilian(8747, 'lodge', 'Hearth lodge', 44),
    { contentId: 2273, name: 'Cinder den', art: 'hut', radius: 28, height: 50, durability: 0.347, legacyMaterial: wood,
      materialSchedule: [[1, wood]], garrison: { shots: 1, reloadTicks: 45, range: 120 } },
    { contentId: 4253, tactic: 'volley', name: 'Horn hall', art: 'manor', radius: 40, height: 80, durability: 0.8, legacyMaterial: wood,
      materialSchedule: [[1, wood], [5, brick], [13, stone]], garrison: { shots: 3, reloadTicks: 36, range: 150 } },
    { contentId: 2791, tactic: 'ward', name: 'Ash shrine', art: 'abbey', radius: 42, height: 100, durability: 0.9, legacyMaterial: stone,
      materialSchedule: [[1, wood], [5, brick], [10, stone]], garrison: { shots: 3, reloadTicks: 32, range: 155 } },
    { contentId: 8231, name: 'Hellgate', art: 'keep', radius: 43, height: 115, durability: 1, legacyMaterial: stone,
      materialSchedule: [[1, wood], [5, stone]], garrison: { shots: 6, reloadTicks: 30, range: 175 } },
    { contentId: 4441, name: 'Magma cannon', art: 'bombard', bombard, radius: bombard.radius, height: 72, maxHp: bombard.maxHp, legacyMaterial: stone,
      materialSchedule: [[1, wood], [4, brick], [10, stone]], garrison: { shots: 1, reloadTicks: 30, range: 110 } },
    {
      contentId: 3191, name: 'Evil eye', art: 'watchtower', countsAs: 'watchtower', radius: 20, height: 98, maxHp: 1280, legacyMaterial: stone,
      materialSchedule: [[1, wood], [5, brick], [10, stone]], garrison: { shots: 2, reloadTicks: 24, range: 185 },
      recruit: { ticks: 240, ranks: [{ from: 11, unitId: 9467 }, { from: 17, unitId: 48734 }, { from: 24, unitId: 59492 }] },
    },
    {
      contentId: 4703, name: 'Brood pit', art: 'barracks', radius: 30, height: 62, maxHp: 1520, legacyMaterial: wood,
      materialSchedule: [[1, wood], [12, brick]], garrison: { shots: 1, reloadTicks: 28, range: 130 },
      recruit: { ticks: reserveTicks, standingReserve: true, ranks: [{ from: 8, unitId: 2172 }, { from: 13, unitId: 38723 }, { from: 20, unitId: 6804 }] },
      support: { kind: 'attack', range: supportRange, scale: 1.25 },
    },
    {
      contentId: 7151, name: 'Soul well', art: 'hospital', guardBuffer: 70, radius: 30, height: 62, maxHp: 1280, legacyMaterial: wood,
      materialSchedule: [[1, wood], [12, brick]], garrison: { shots: 1, reloadTicks: 30, range: 120 },
      recruit: { ticks: 300, ranks: [{ from: 7, unitId: 17978 }] },
      support: { kind: 'heal', range: supportRange, amount: 64 },
    },
    {
      contentId: 6491, name: 'Ember forge', art: 'workshop', radius: 30, height: 62, maxHp: 1280, legacyMaterial: wood,
      materialSchedule: [[1, wood], [14, brick]], garrison: { shots: 1, reloadTicks: 30, range: 120 },
      recruit: { ticks: 270, ranks: [{ from: 9, unitId: 32273 }] },
      support: { kind: 'repair', range: supportRange, fraction: 0.03, maxPerPulse: 80 },
    },
    {
      contentId: 2309, tactic: 'charge', name: 'Wrath vault', art: 'arsenal', radius: 30, height: 68, maxHp: 1680, legacyMaterial: stone,
      materialSchedule: [[1, wood], [10, brick], [15, stone]], garrison: { shots: 2, reloadTicks: 28, range: 140 },
      support: { kind: 'recovery', range: supportRange, ticks: 10 },
    },
    {
      contentId: 3491, name: 'Imp nest', art: 'house', countsAs: 'house', radius: 25, height: 54, maxHp: 640, legacyMaterial: wood,
      materialSchedule: [[1, wood]], garrison: { shots: 1, reloadTicks: 50, range: 105 },
      recruit: { ticks: 270, ranks: [{ from: 6, unitId: 18792 }] },
    },
    {
      contentId: 4799, tactic: 'cinders', name: 'Field cauldron', art: 'mill', countsAs: 'house', plot: true, radius: 22, height: 66, maxHp: 800, legacyMaterial: wood,
      materialSchedule: [[1, wood], [15, brick]], garrison: { shots: 1, reloadTicks: 50, range: 105 },
      recruit: { ticks: 210, ranks: [{ from: 6, unitId: 18792 }] },
    },
    {
      contentId: 6781, name: 'Maw pen', art: 'menagerie', countsAs: 'menagerie', radius: 42, height: 100, maxHp: 2160, legacyMaterial: stone,
      materialSchedule: [[1, wood], [22, stone]], garrison: { shots: 3, reloadTicks: 36, range: 145 },
      recruit: { ticks: 900, ranks: [{ from: 22, unitId: 10687 }] }, placementOdds: 6,
    },
    {
      contentId: 5021, name: 'Hookwing roost', art: 'aviary', countsAs: 'aviary', radius: 30, height: 68, maxHp: 1400, legacyMaterial: wood,
      materialSchedule: [[1, wood], [18, brick]], garrison: { shots: 2, reloadTicks: 36, range: 140 },
      recruit: { ticks: 450, ranks: [{ from: 16, unitId: 40796 }] }, placementOdds: 3,
    },
    {
      contentId: 5573, name: 'Flint den', art: 'stables', countsAs: 'stables', radius: 30, height: 62, maxHp: 1200, legacyMaterial: wood,
      materialSchedule: [[1, wood], [16, brick]], garrison: { shots: 1, reloadTicks: 38, range: 125 },
      recruit: { ticks: 330, ranks: [{ from: 12, unitId: 40609 }] }, placementOdds: 2,
    },
    { contentId: 1531, name: 'Ash wall', art: 'rampart', legacyMaterial: stone, materialSchedule: [[1, wood], [5, brick], [10, stone]], height: 24, garrison: { shots: 1, reloadTicks: 75, range: 115 } },
    { contentId: 1091, name: 'Ember gate', art: 'gate', legacyMaterial: stone, materialSchedule: [[1, wood], [7, brick], [15, stone]] },
  ],
} as const satisfies Record<Race, readonly BuildingDefinition[]>
