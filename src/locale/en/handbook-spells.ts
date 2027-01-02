import type { Spell } from '../../content/spells.ts'
import type { Row } from '../../handbook-damage.ts'
import { buildingMaterial, friendlyFire, friendlyFireWarning, walls } from './handbook.ts'
import { air, blocked, ground, hit, miss } from './handbook-facts.ts'

const wood = buildingMaterial('wood')
const stone = buildingMaterial('stone')
const grounded: Row = ['ground', ground, 'Hits enemies', 'Affects enemies on the ground.', 'yes']
const flying: Row = ['air', air, 'Hits enemies', 'Can hit enemies in flight.', 'yes']
const missesAir: Row = ['air', air, miss, 'Fliers are safe until they land.', 'no']
const hitsWood: Row = ['wood', wood, hit, 'Damages wooden buildings.', 'yes']
const hitsStone: Row = ['stone', stone, hit, 'Damages stone buildings.', 'yes']
const missesStone: Row = ['stone', stone, blocked, 'Stone buildings resist this spell.', 'no']
const hitsWalls: Row = ['wall', walls, hit, 'Damages wooden and stone defenses.', 'yes']
const missesWalls: Row = ['wall', walls, blocked, 'Walls and gates stay intact.', 'no']
const catastrophe: Row[] = [
  ['warning', friendlyFire, 'Both armies', friendlyFireWarning],
  ['building', 'Settlements', 'Destroyed', 'Check the impact area before casting.'],
]

export const targets = {
  fireball: [
    ['ground', ground, 'Hits both armies', 'Your own ground troops can die in the blast.'], missesAir,
    ['wood', wood, 'Hits and ignites', 'Wooden buildings take damage and catch fire.', 'yes'], missesStone, missesWalls,
  ],
  healing: [['troops', 'Allies', 'Troops only', 'Heals your troops, including fliers. The wizard cannot be healed this way.']],
  shockWave: [['ground', ground, 'Stuns enemies', 'Pushes enemies back and stuns them.', 'yes'], missesAir],
  arrowStorm: [grounded, flying, ['building', 'Structures', blocked, 'Arrows spare buildings, walls and gates.', 'no']],
  giantsFist: [grounded, missesAir, hitsWood, hitsStone, hitsWalls],
  iceWall: [['ground', ground, 'Blocks both sides', 'Pushes ground troops aside and blocks their path.']],
  protectiveDome: [['bow', 'Enemy shots', 'Blocks entry', 'Only stops shots fired from outside the dome.']],
  tornado: [grounded, flying, hitsWood, missesStone, missesWalls],
  earthquake: [hitsWalls, hitsStone, ['wood', wood, blocked, 'Wooden buildings survive the quake.', 'no'],
    ['troops', 'Troops', blocked, 'Both armies are safe.', 'no']],
  portal: [['wall', 'Inside walls', 'Summon troops', 'Choose open ground inside the portal, even behind intact walls.']],
  resurrection: [['troops', 'Fallen troops', 'Both armies', 'Each body can rise only once.']],
  timeStop: [['time', 'Frozen', 'Enemies, towers and shots', 'Your own troops keep fighting.']],
  armageddon: catastrophe, blackHole: catastrophe, cataclysm: catastrophe, moonfall: catastrophe,
} satisfies Record<Spell, Row[]>

export const cooldownHint = 'Time to recover one charge.'
export const radiusHint = 'Distance from the center to the edge of the effect.'
export const shotsBlocked = 'Shots blocked'
export const meteorsPerShower = 'Meteors per shower'
export const stun = 'Stun'
