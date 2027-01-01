import type { Location } from '../../generation/campaign-base.ts'
import { moveToPoint } from './tools.ts'

export const categories = {
  creatures: 'Creatures', spells: 'Spells', buildings: 'Buildings',
  settlements: 'Settlements', materials: 'Materials', basics: 'Basics',
}
export const sections = 'Bestiary sections'
export const range = 'Range'
export const flammable = 'Flammable'
export const fireproof = 'Fireproof'
export const wizard = 'Wizard'
export const terrainGuide = 'Each troop fights better on its own terrain, whoever owns the land. Even fliers use the ground below. A direct attack uses the attacker’s terrain when it strikes or fires and the target’s terrain at impact. If both are on native terrain, the bonuses cancel. Troops also take less damage from tower arrows, shells and beams. Spells, healing and immunities stay unchanged.'
export const wizardGuide = `Drag the wizard or use ${moveToPoint} to move his circle. Troops beyond summoning range vanish. A lethal hit ends the campaign unless Phoenix or Second Life saves him.`
export const topics = [
  ['Summoning', 'Choose a troop. Drag on open ground within reach of the wizard or a friendly settlement. Hold to send a steady stream. Kingdom upgrades extend your reach along roads and across captured land.'],
  ['Army & Skills', 'Mix factions freely. Drag a troop or spell onto the bar to give it a shortcut.'],
  ['World limits', 'The starter swarm is unlimited. Other troops have a limit across the map. Recall them to free space.'],
  ['Capture', 'Destroy every building and defeat every guard. Stronger targets and a larger kingdom earn you more points. Spend them on upgrades or settlements.'],
  ['Kingdom', 'Learn Raise Settlement in Upgrades. Move the wizard near captured ruins. Aim Raise Settlement at the region, choose an unlocked faction and confirm the cost. Cast again to grow the settlement.'],
  ['Garrisons', 'An alarm calls the whole garrison to defend the settlement. Military buildings keep sending reinforcements. Your guards use your troop upgrades and take no places in your army.'],
  ['Walls', 'Break a gate or wall to draw inside. Send Imps or Peasants against wooden doors. Even a huge swarm cannot scratch stone. Bring a Battering Ram or Demolition Demons. Each inner wall needs its own breach.'],
  ['World map', 'Battles continue while you scout. Cast spells at any zoom. Zoom in to draw your army.'],
]

export const settlements = {
  Farmstead: 'A small settlement built around a hut. Try a swarm here first.',
  Village: 'Look for isolated homes and mills. Check for walls before drawing near the center.',
  Town: 'Send troops down side streets to find exposed buildings before you attack the center.',
  Castle: 'A walled keep. Check the terrain for a passable route to the gate.',
  Stronghold: 'A fortified settlement. Breach the perimeter with siege troops, then send in the swarm.',
  City: 'A large district with several approaches. Destroy buildings that send reinforcements first.',
  Fortress: 'A walled city. Look for an inner wall or moat before attacking the keep.',
  Citadel: 'Several defensive lines protect the center. Secure each gate before moving the wizard up.',
  Outpost: 'Guards a road to a metropolis. Capture it separately for its own reward.',
  Metropolis: 'A vast city with moats and guarded bridges. Even an attack on the outskirts draws the giant guardian into battle.',
} satisfies Record<Location['kind'], string>
