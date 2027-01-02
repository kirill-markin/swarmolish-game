import type { Spell } from '../../content/spells.ts'
import type { Row } from '../../handbook-damage.ts'
import { friendlyFire, friendlyFireWarning, structureMaterial, walls } from './handbook.ts'
import { air, armor, blocked, ground, groundTip, hit, miss } from './handbook-facts.ts'

const wood = structureMaterial('wood', 'building')
const stone = structureMaterial('stone', 'building')
const grounded: Row = ['ground', ground, 'Hits enemies', groundTip, 'yes']
const flying: Row = ['air', air, 'Hits enemies', undefined, 'yes']
const missesAir: Row = ['air', air, miss, 'Fliers are safe until they land.', 'no']
const hitsWood: Row = ['wood', wood, hit, undefined, 'yes']
const hitsStone: Row = ['stone', stone, hit, undefined, 'yes']
const missesStone: Row = ['stone', stone, blocked, undefined, 'no']
const hitsWalls: Row = ['wall', walls, hit, 'Damages wooden and stone defenses.', 'yes']
const missesWalls: Row = ['wall', walls, blocked, 'Walls and gates stay intact.', 'no']
const catastrophe: Row[] = [
  ['warning', friendlyFire, 'Both armies', friendlyFireWarning],
  ['building', 'Settlements', 'Destroyed', 'Check the impact area before casting.'],
]

export const targets = {
  fireball: [
    ['ground', ground, 'Hits both armies', 'Your own ground troops can die in the blast.'], missesAir,
    ['wood', wood, 'Hits and ignites', undefined, 'yes'], missesStone, missesWalls,
  ],
  healing: [['troops', 'Allies', 'Troops only', 'Heals your troops, including fliers. The wizard cannot be healed this way.']],
  shockWave: [['ground', ground, 'Stuns enemies', groundTip, 'yes'], missesAir],
  arrowStorm: [grounded, flying, ['armor', armor, 'Reduces each volley'],
    ['building', 'Structures', blocked, 'Arrows spare buildings, walls and gates.', 'no']],
  giantsFist: [grounded, missesAir, hitsWood, hitsStone, hitsWalls],
  iceWall: [['ground', ground, 'Blocks both sides', groundTip]],
  protectiveDome: [['bow', 'Enemy shots', 'Blocks entry', 'Only stops shots fired from outside the dome.']],
  tornado: [grounded, flying, hitsWood, missesStone, missesWalls],
  earthquake: [hitsWalls, hitsStone, ['wood', wood, blocked, undefined, 'no'],
    ['troops', 'Troops', blocked, 'Both armies are safe.', 'no']],
  portal: [['wall', 'Inside walls', 'Summon troops']],
  resurrection: [['troops', 'Fallen troops', 'Both armies']],
  timeStop: [['time', 'Frozen', 'Enemies, towers and shots']],
  armageddon: catastrophe, blackHole: catastrophe, cataclysm: catastrophe, moonfall: catastrophe,
} satisfies Record<Spell, Row[]>

export const cooldownHint = 'Time to recover one charge.'
export const radiusHint = 'Distance from the center to the edge of the effect.'
export const shotsBlocked = 'Shots blocked'
export const meteorsPerShower = 'Meteors per shower'
export const stun = 'Stun'
