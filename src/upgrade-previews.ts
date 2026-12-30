import type { Race } from './content/races.ts'
import { unitFor, type PostRole, type UnitSlot } from './content/units.ts'
import type { Ability, Spell, Upgrade } from './progression.ts'

export type Perk = readonly [icon: Ability | Upgrade | Spell, effect: string]

const perks: Record<Race, Record<PostRole, readonly [Perk, Perk]>> = {
  demons: {
    worker: [['march', '+10% speed'], ['reserves', 'Summon a twin every fifth stroke']],
    infantry: [['swords', '+15% backstab damage'], ['fury', 'Backstabs restore health']],
    infantryVeteran: [['lastBlast', '+25% stagger duration'], ['swords', 'Strike again after an interrupt']],
    infantryElite: [['deadeye', '+1s exposure duration'], ['fury', 'Spread exposure on a kill']],
    archer: [['longbows', '+10% range'], ['fireArrows', 'Ignite slowed targets']],
    archerVeteran: [['multishot', 'Hit a third target at close range'], ['deadeye', '+10% close-range damage']],
    archerElite: [['lastBlast', '+20% burst radius'], ['fireArrows', 'Leave burning ground on impact']],
    medic: [['march', '+15% speed'], ['fury', 'Healed allies attack faster']],
    fast: [['march', 'Sprint toward wounded prey'], ['deadeye', '+20% damage to wounded prey']],
    flier: [['march', '+10% flight speed'], ['lastBlast', 'Stun nearby troops on landing']],
    engineer: [['siegecraft', '+15% damage to armored walls'], ['fireArrows', 'Ignite guards near a breach']],
    greatsword: [['swords', '+10% sweep damage'], ['fury', 'Heal for each enemy hit']],
    greatswordVeteran: [['swords', '+10% sweep reach'], ['lastBlast', 'Interrupt attacking enemies']],
    greatswordElite: [['deadeye', '+15% damage against armor'], ['swords', 'Halve windup after a kill']],
    legendary: [['lastBlast', '+10% bite radius'], ['fury', 'Devour slowed troops to heal']],
  },
  humans: {
    worker: [['swords', '+10% damage to flanked troops'], ['sappers', 'Rally allies after felling a house']],
    infantry: [['march', 'Sprint to intercept attackers'], ['swords', '+10% damage to attacking troops']],
    infantryVeteran: [['shieldWall', 'Brace while moving'], ['swords', 'Strike faster after a block']],
    infantryElite: [['shieldWall', '+15% cover radius'], ['aegis', 'Negate the first intercepted arrow']],
    archer: [['longbows', '+10% range'], ['multishot', 'Fire twice after running into range']],
    archerVeteran: [['deadeye', '+15% damage at long range'], ['march', 'Retreat faster between shots']],
    archerElite: [['multishot', 'Pierce one more target'], ['deadeye', '+15% damage on piercing hits']],
    medic: [['aegis', 'Ward a healed ally'], ['reserves', '+10% healing']],
    fast: [['swords', '+10% lance reach'], ['lastBlast', 'Knock enemies back on a charge']],
    flier: [['longbows', '+10% range'], ['volley', 'Fire a volley on landing']],
    engineer: [['siegecraft', '+15% damage to stone walls'], ['sappers', 'Crack adjacent wall sections']],
    greatsword: [['swords', '+10% sweep radius'], ['shieldWall', 'Block arrows during windup']],
    greatswordVeteran: [['march', '+10% gallop speed'], ['fury', 'Rally allies after a counterattack']],
    greatswordElite: [['swords', '+15% aerial strike damage'], ['aegis', 'Shield nearby allies on landing']],
    legendary: [['siegecraft', '+15% ram damage'], ['sappers', 'Silence garrisons for 1s longer']],
  },
}

export const skillPerks: Record<Ability | Upgrade, readonly [Perk, Perk]> = {
  shields: [['shieldWall', 'Block a second hit'], ['aegis', 'Share a block with a nearby ally']],
  swords: [['fury', 'Extra damage on the first swing'], ['haste', 'Faster swings after a kill']],
  volley: [['multishot', 'Fire a burst every third shot'], ['haste', 'Draw faster after moving']],
  longbows: [['deadeye', 'Increase damage at long range'], ['volley', 'Faster arrows']],
  march: [['haste', 'Sprint after summoning'], ['reserves', 'Nearby allies share the sprint']],
  lastBlast: [['lastBlast', '+20% blast radius'], ['fireArrows', 'Ignite the ground']],
  shieldWall: [['shields', 'Block a second arrow'], ['aegis', 'Protect nearby archers']],
  fireArrows: [['fireArrows', '+2s burn duration'], ['lastBlast', 'Spread fire to adjacent walls']],
  multishot: [['volley', 'Fire one extra arrow'], ['longbows', 'Seek targets farther away']],
  deadeye: [['longbows', 'Pierce the first guard'], ['fury', 'Execute wounded guards']],
  sappers: [['siegecraft', 'Breach one extra wall section'], ['lastBlast', 'Damage guards in the breach']],
  siegecraft: [['sappers', 'Extra gate damage'], ['fury', 'Boost attacks after a breach']],
  reserves: [['march', 'Reinforcements sprint into battle'], ['reserves', 'An extra row joins each wave']],
}

export const mastery: readonly (readonly [Perk, Perk, Perk])[] = [
  [['fury', 'Berserk at half health'], ['swords', 'Chain kills prolong Berserk'], ['lastBlast', 'Finish Berserk with a blast']],
  [['shieldWall', 'Guard nearby allies'], ['aegis', 'Intercept the first lethal hit'], ['reserves', 'Rally allies after a rescue']],
]

export function spellPerks(icon: Perk[0], effect: string): readonly Perk[] {
  return [['march', 'Reduce cooldown by 2s'], ['reserves', 'Store a second charge'],
    [icon, effect], ['volley', 'Repeat the cast at half strength']]
}

export function unitPerks(race: Race, troop: UnitSlot): readonly Perk[] {
  const { post, line } = unitFor(race, troop)
  if (!post) throw new RangeError('Missing upgrade role for ' + troop)
  const bonus: Perk = line === 'medic' ? ['shieldWall', 'Heal a second ally']
    : line === 'ranged' ? ['volley', '+10% projectile speed'] : ['shields', 'Take 15% less arrow damage']
  return [...perks[race][post], bonus, ['haste', '+5% action speed']]
}
