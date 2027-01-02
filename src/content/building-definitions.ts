import { armor } from './armor.ts'
import type { CivilianSite } from './building-art.ts'
import { reserveTicks } from './battle-rules.ts'
import type { BuildingDefinition } from './buildings.ts'
import { bombard } from './bombard.ts'
import { materialId } from './materials.ts'
import type { Race } from './races.ts'

const { wood, stone } = materialId
export const supportRange = 210
export { reserveTicks }

const timber = { armor: armor.unarmored, defaultMaterial: wood, materialSchedule: [[1, wood]] } as const
const fortified = { armor: armor.unarmored, defaultMaterial: stone, materialSchedule: [[1, wood], [5, stone]] } as const
const rampart = { ...fortified, art: 'rampart', armor: armor.wall, height: 24, garrison: { shots: 1, reloadTicks: 60, range: 115 } } as const
const gate = { art: 'gate', armor: armor.gate, defaultMaterial: stone, materialSchedule: [[1, wood], [7, stone]] } as const
const seat = { ...fortified, art: 'keep', armor: armor.armored, radius: 43, height: 115, durability: 2 } as const
const artillery = { ...fortified, art: 'bombard', bombard, radius: bombard.radius, height: 72, maxHp: bombard.maxHp } as const
const lookout = { ...fortified, art: 'watchtower', countsAs: 'watchtower', radius: 20, height: 98, maxHp: 1800 } as const
const barracks = { art: 'barracks', armor: armor.unarmored, radius: 30, height: 62, maxHp: 2000, defaultMaterial: wood,
  materialSchedule: [[1, wood], [12, stone]] } as const
const workshop = { art: 'workshop', armor: armor.unarmored, radius: 30, height: 62, maxHp: 1600, defaultMaterial: wood,
  materialSchedule: [[1, wood], [14, stone]] } as const
const stables = { art: 'stables', armor: armor.unarmored, countsAs: 'stables', radius: 30, height: 62, maxHp: 1800, defaultMaterial: wood,
  materialSchedule: [[1, wood], [16, stone]], placementOdds: 2 } as const

function civilian(contentId: number, art: CivilianSite, name: string, height: number) {
  return { ...timber, contentId, art, name, height, radius: 22, maxHp: 144, civilian: true } as const
}

const hut = { ...timber, art: 'hut', radius: 28, height: 50, durability: 0.35 } as const
const manor = { ...fortified, art: 'manor', radius: 40, height: 80, durability: 1 } as const
const abbey = { ...fortified, art: 'abbey', radius: 42, height: 100, durability: 1.25 } as const
const house = { ...timber, art: 'house', countsAs: 'house', radius: 25, height: 54, maxHp: 720 } as const
const mill = { ...timber, art: 'mill', countsAs: 'house', plot: true, radius: 22, height: 66, maxHp: 900,
  yard: { spacing: 152, radius: 238 } } as const

export const retiredBuildingIds = [2909, 5393, 7919, 7151, 2309] as const

export const buildingDefinitions = {
  humans: [
    civilian(7463, 'market', 'Cloth market', 42), civilian(7499, 'inn', 'Roadside inn', 51),
    civilian(7537, 'bakery', 'Bakehouse', 48), civilian(7573, 'granary', 'Granary', 42),
    civilian(7621, 'smithy', 'Smithy', 49), civilian(7669, 'chapel', 'Wayside chapel', 54),
    civilian(7723, 'cottage', 'Thatched cottage', 36), civilian(7759, 'lodge', 'Timber lodge', 44),
    { ...hut, contentId: 1723, name: 'Hut' },
    { ...manor, contentId: 3251, name: 'Manor' },
    { ...abbey, contentId: 1021, name: 'Abbey' },
    { ...house, contentId: 1609, name: 'Village house' },
    { ...mill, contentId: 1327, name: 'Windmill' },
    { ...seat, contentId: 5189, name: 'Castle', garrison: { shots: 8, reloadTicks: 30, range: 175 } },
    { ...lookout, contentId: 2411, name: 'Watchtower', tactic: 'collapse', garrison: { shots: 3, reloadTicks: 24, range: 370 } },
    { ...artillery, contentId: 3511, name: 'Bombard Tower', tactic: 'explosive' },
    { ...barracks, contentId: 4513, name: 'Barracks',
      recruit: { ticks: reserveTicks, standingReserve: true, ranks: [{ from: 1, unitId: 10863 }, { from: 12, unitId: 15602 }] } },
    { ...barracks, contentId: 9029, name: 'Militia Hall', recruit: { ticks: 90, ranks: [{ from: 1, unitId: 44593 }] } },
    { ...barracks, contentId: 9041, name: 'Shield Barracks', recruit: { ticks: 180, ranks: [{ from: 1, unitId: 10863 }] } },
    { ...barracks, contentId: 9043, name: 'Medic Academy', art: 'hospital', recruit: { ticks: 480, ranks: [{ from: 1, unitId: 61883 }] } },
    { ...workshop, contentId: 9049, name: 'Ram Workshop', recruit: { ticks: 660, ranks: [{ from: 1, unitId: 12834 }] } },
    { ...workshop, contentId: 9059, name: 'Catapult Workshop', recruit: { ticks: 900, ranks: [{ from: 1, unitId: 70341 }] } },
    { ...stables, contentId: 3761, name: 'Stables', recruit: { ticks: 330, ranks: [{ from: 12, unitId: 10685 }] } },
    { contentId: 5113, name: 'Hospital', art: 'hospital', armor: armor.unarmored, guardBuffer: 70, radius: 30, height: 62, maxHp: 1600, defaultMaterial: wood,
      materialSchedule: [[1, wood], [12, stone]], support: { kind: 'heal', range: supportRange, amount: 80 } },
    { ...workshop, contentId: 5693, name: 'Workshop', support: { kind: 'repair', range: supportRange, fraction: 0.04, maxPerPulse: 120 } },
    { ...rampart, contentId: 1619, name: 'Rampart' },
    { ...gate, contentId: 1291, name: 'Gate' },
  ],
  demons: [
    civilian(8461, 'market', 'Ember bazaar', 42), civilian(8501, 'inn', 'Horn tavern', 51),
    civilian(8537, 'bakery', 'Cinder oven', 48), civilian(8597, 'granary', 'Ash store', 42),
    civilian(8623, 'smithy', 'Coal smithy', 49), civilian(8663, 'chapel', 'Flame temple', 54),
    civilian(8713, 'cottage', 'Ash cottage', 36), civilian(8747, 'lodge', 'Hearth lodge', 44),
    { ...hut, contentId: 2273, name: 'Cinder den' },
    { ...manor, contentId: 4253, name: 'Horn hall' },
    { ...abbey, contentId: 2791, name: 'Ash shrine' },
    { ...house, contentId: 3491, name: 'Imp nest' },
    { ...mill, contentId: 4799, name: 'Field cauldron' },
    { ...seat, contentId: 8231, name: 'Hell Portal', recruit: { ticks: 45, ranks: [{ from: 1, unitId: 18792 }] } },
    { ...lookout, contentId: 3191, name: 'Evil Eye', tactic: 'beam', garrison: { shots: 1, reloadTicks: 18, range: 370 } },
    { ...artillery, contentId: 4441, name: 'Magma Cannon', tactic: 'magma' },
    { ...barracks, contentId: 4703, name: 'Brood Pit',
      recruit: { ticks: reserveTicks, standingReserve: true, ranks: [{ from: 1, unitId: 48734 }, { from: 12, unitId: 6804 }] } },
    { ...barracks, contentId: 9067, name: 'Imp Warren', recruit: { ticks: 90, ranks: [{ from: 1, unitId: 18792 }] } },
    { ...barracks, contentId: 9091, name: 'Spinecaster Pit', recruit: { ticks: 180, ranks: [{ from: 1, unitId: 48734 }] } },
    { ...stables, contentId: 5573, name: 'Hellhound Den', recruit: { ticks: 330, ranks: [{ from: 12, unitId: 40609 }] } },
    { contentId: 5021, name: 'Harpy Roost', art: 'aviary', armor: armor.unarmored, countsAs: 'aviary', radius: 30, height: 68, maxHp: 1800, defaultMaterial: wood,
      materialSchedule: [[1, wood], [18, stone]], recruit: { ticks: 450, ranks: [{ from: 16, unitId: 40796 }] }, placementOdds: 3 },
    { ...workshop, contentId: 6491, name: 'Infernal Forge', tactic: 'explosive',
      recruit: { ticks: 270, ranks: [{ from: 1, unitId: 32273 }] } },
    { contentId: 6781, name: 'Maw Pen', art: 'menagerie', armor: armor.unarmored, countsAs: 'menagerie', radius: 42, height: 100, maxHp: 3600, defaultMaterial: stone,
      materialSchedule: [[1, wood], [22, stone]], recruit: { ticks: 900, ranks: [{ from: 22, unitId: 10687 }] }, placementOdds: 6 },
    { ...rampart, contentId: 1531, name: 'Ash wall' },
    { ...gate, contentId: 1091, name: 'Ember gate' },
  ],
} as const satisfies Record<Race, readonly BuildingDefinition[]>
