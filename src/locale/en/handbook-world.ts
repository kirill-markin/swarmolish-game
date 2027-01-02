import { ground, type Ground } from '../../content/ground.ts'
import type { Prop } from '../../generation/neighborhood.ts'
import { terrainName } from './handbook.ts'

export const terrain = 'Terrain'
export const groundTroops = 'Ground troops'
export const passable = 'Can cross'
export const blocked = 'Blocked'
export const roadSpeed = '40% faster for both armies'
export const summoning = 'Summoning'
export const nativeTo = 'Native to'
const openLand = 'Draw troops on open ground within reach.'
export const surface = {
  [ground.grass]: [terrainName('humans', undefined), openLand],
  [ground.ash]: [terrainName('demons', undefined), openLand],
  [ground.high]: ['High ground', 'Use a slope to reach the top.'],
  [ground.slope]: ['Slope', 'Lead ground troops between low and high ground here.'],
  [ground.cliff]: ['Cliff', 'Look for a slope or send fliers over the edge.'],
  [ground.ravine]: ['Ravine', 'Draw troops on the far side if it’s within reach.'],
  [ground.water]: ['Water', 'Look for a bridge or send fliers across.'],
  [ground.lava]: ['Lava', 'Send fliers across from solid ground.'],
  [ground.mountain]: ['Mountain', 'Find a pass or send fliers over the peak.'],
  [ground.tree]: ['Tree', 'Draw troops in a clearing or along the forest edge.'],
  [ground.needle]: ['Basalt spire', 'Draw troops in the gaps between spires.'],
  road: ['Road', 'Follow roads to nearby settlements.'],
} satisfies Record<Ground | 'road', [string, string]>

export const level = 'Level'
export const faction = 'Faction'
export const friendly = 'Your settlement'
export const enemy = 'Enemy settlement'
export const clearing = 'Clearing'
export const opening = 'Draw troops near the wizard to defend the clearing.'
export const rebuild = 'Use Raise Settlement to build on captured land.'
export const grow = 'Cast Raise Settlement again to grow this settlement.'
export const recovery = 'Recovery'
export const outsideCombat = 'Regain HP out of combat.'
export const resident = 'Resident'
export const flee = 'Flees nearby attackers and returns to work when safe.'
export const repairs = 'Repairs'
export const repairTargets = 'Damaged buildings, gates and walls'
export const capture = 'Capture'
export const optional = 'Not required'
export const scenery = 'Decoration'
export const decorative = 'Troops can pass through. This decoration has no effect on capture.'
export const props = {
  lamp: 'Street lamp', sign: 'Signpost', well: 'Well', stall: 'Market stall', fence: 'Fence',
  cart: 'Cart', yard: 'Yard supplies', crate: 'Crate', bench: 'Bench', planter: 'Planter', sculpture: 'Sculpture',
  ornamentalTree: 'Ornamental tree',
} satisfies Record<Prop['kind'] | 'sculpture' | 'ornamentalTree', string>
