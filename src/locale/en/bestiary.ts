import type { Topic } from '../../bestiary-pages.ts'
import type { FactIcon } from '../../handbook-icons.ts'
import type { Row } from '../../handbook-damage.ts'
import type { Location } from '../../generation/campaign-base.ts'
import { armyTitle, moveToPoint } from './tools.ts'
import { armor, armorTip, penetration, penetrationTip } from './handbook-facts.ts'

export const categories = {
  creatures: 'Creatures', spells: 'Spells', buildings: 'Buildings',
  settlements: 'Settlements', basics: 'Basics',
}
export const back = 'Back'
export const sections = 'Bestiary sections'
export const gettingStarted = 'Getting started'
export const materials = 'Materials'
export const conquest = 'Conquest'
export const actions = 'Wizard actions'
export const kingdomMagic = 'Kingdom magic'
export const alternative = 'Alternative'
export const wizard = 'Wizard'
export const wizardGuide = `Drag the wizard or use ${moveToPoint} to move his circle.`
export const wizardRows: Row[] = [
  ['troops', 'Out of reach', 'Troops vanish beyond summoning range.'],
  ['warning', 'Lethal hit', 'Ends the campaign unless Phoenix or Second Life saves you.'],
]
export const terrainGuide = 'Fight on native ground, even in enemy lands. Fliers use the ground below.'
export const terrainRows: Row[] = [
  ['sword', 'Attack', 'Uses your ground at launch.'],
  ['shield', 'Defense', 'Uses your ground at impact. Includes tower shots, shells and beams.'],
  ['info', 'Both on home ground', 'Bonuses cancel.'],
  ['magic', 'Unchanged', 'Spells, healing and immunities.'],
]
type Guide = [id: Topic, symbol: FactIcon, name: string, description: string, rows: Row[]]
export const firstSteps: Guide[] = [
  ['summon', 'magic', 'Summoning', 'Choose a troop. Drag on open ground or hold for a steady stream.', [
    ['range', 'In reach', 'Near your wizard or a friendly settlement.'],
    ['training', 'Kingdom upgrades', 'Extend reach to roads and captured land.'],
  ]],
  ['army', 'training', armyTitle, 'Mix troops from any faction.', [
    ['move', 'Assign a shortcut', 'Drag a troop or spell onto the bar.'],
  ]],
  ['armor', 'armor', armor, 'Troops, buildings, gates and walls can all have armor.', [
    ['target', penetration, penetrationTip],
    ['armor', armor, armorTip],
    ['sword', 'Knights and Crushers', 'Deal extra damage to troops with armor.'],
    ['siege', 'Battering Rams', 'Deal extra damage to gates and walls.'],
  ]],
  ['limits', 'troops', 'World limits', 'Recall troops to free slots.', [
    ['troops', 'Imps and Peasants', 'Unlimited'],
    ['info', 'Other troops', 'One limit per type across the map.'],
  ]],
]
export const conquestTopics: Guide[] = [
  ['capture', 'sword', 'Capture', 'Destroy every building and defeat every guard.', [
    ['cost', 'Earn more points', 'Attack tougher targets and expand your kingdom.'],
    ['training', 'Spend points', 'Buy upgrades or build settlements.'],
  ]],
  ['kingdom', 'building', 'Kingdom', 'Learn Raise Settlement in Upgrades.', [
    ['building', 'Found', 'Move near captured ruins and cast there.'],
    ['cost', 'Confirm', 'Choose an unlocked faction and pay the cost.'],
    ['magic', 'Grow', 'Cast again on your settlement.'],
  ]],
  ['garrisons', 'shield', 'Garrisons', 'An alarm calls every guard.', [
    ['building', 'Reinforcements', 'Military buildings keep training guards.'],
    ['shield', 'Your guards', 'Use your upgrades and take no summon slots.'],
  ]],
  ['walls', 'wall', 'Walls', 'Breach each ring to draw inside.', [
    ['wood', 'Wooden doors', 'Send Imps or Peasants.'],
    ['stone', 'Stone defenses', 'Use a Battering Ram or Demolition Demons.'],
  ]],
  ['map', 'ground', 'World map', 'Battles continue while you scout.', [
    ['magic', 'Cast spells', 'At any zoom'],
    ['troops', 'Draw troops', 'Zoom in'],
  ]],
]

export const settlementGroups = [
  { title: 'Countryside', kinds: ['Farmstead', 'Village'] },
  { title: 'Towns & cities', kinds: ['Town', 'City', 'Metropolis'] },
  { title: 'Military sites', kinds: ['Outpost', 'Castle', 'Stronghold', 'Fortress', 'Citadel'] },
] satisfies { title: string, kinds: Location['kind'][] }[]

export const settlements = {
  Farmstead: 'Try your first swarm around the hut.',
  Village: 'Pick off lone homes and mills. Check for walls near the center.',
  Town: 'Raid exposed buildings along side streets before pushing into the center.',
  Castle: 'Find a clear route to the gate of the walled keep.',
  Stronghold: 'Breach the outer wall with siege troops, then send in the swarm.',
  City: 'Attack from several sides. Destroy buildings that send reinforcements first.',
  Fortress: 'Check for an inner wall or moat before attacking the keep.',
  Citadel: 'Break through one line at a time. Secure each gate before moving the wizard up.',
  Outpost: 'Guards a road to a metropolis. Capture it for a separate reward.',
  Metropolis: 'Watch the bridges over the moats. Even on the outskirts, the guardian hunts your wizard.',
} satisfies Record<Location['kind'], string>
