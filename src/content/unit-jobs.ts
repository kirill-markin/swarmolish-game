import type { Race } from './races.ts'
import { unit, type UnitId } from './units.ts'

const jobs = {
  [unit.worker]: [
    'Draw on opposite sides of a target. A Peasant doubles its damage when an ally is in reach on the far side.',
    'Slip into narrow gaps and chip away with quick claws.',
  ],
  [unit.infantry]: [
    'Send Infantry to intercept nearby enemies already fighting before they reach the rest of the line.',
    'Draw behind engaged enemies. A Cinderblade doubles its damage when it hits from behind.',
  ],
  [unit.archer]: [
    'An Archer draws its first shot sooner when it arrives on the run. Draw just outside bow range to get it moving.',
    'Shoot enemies while they are moving to slow their advance for 18 ticks.',
  ],
  [unit.infantryVeteran]: [
    'Point a stationary Warden into incoming arrows to halve the damage. Narrow approaches keep fire in front of its shield.',
    'Draw into reach before an enemy releases its attack. The hammer cancels windup and staggers the target for 9 ticks.',
  ],
  [unit.archerVeteran]: [
    'Set up beyond ordinary bow range. At 72 units or closer the Longbow draws its first shot sooner.',
    'Draw close to grouped enemies. A short-range volley can send a second spine into a neighbor.',
  ],
  [unit.medic]: [
    'Keep wounded front-line allies fighting from a short distance.',
    'Follow fast allies and patch their wounds at close range.',
  ],
  [unit.infantryElite]: [
    'Draw a Captain between nearby allies and enemy archers. Its shield takes the arrows for the troops behind it.',
    'Open a fight with the Kiln Breaker. Its blows mark enemies for 36 ticks and marked targets take 50% more damage from troop attacks.',
  ],
  [unit.archerElite]: [
    'Look for enemies lined up behind one another. The crossbow can pierce one extra enemy in the same lane.',
    'Spit into a packed approach. The burst slows nearby ground troops at its landing point for 18 ticks.',
  ],
  [unit.engineer]: [
    'Open breaches with a portable screw ram braced against the wall.',
    'Chew through masonry with repeated short drills.',
  ],
  [unit.fast]: [
    'Leave room for the tip of the lance. From a gap of at least 7 units its first thrust lands sooner.',
    'Send Jackals after other troops draw blood. They favor nearby enemies at half health or lower.',
  ],
  [unit.flier]: [
    'Cross terrain barriers to find an open firing lane.',
    'Cross obstacles and dive on isolated troops where there is room to land.',
  ],
  [unit.greatsword]: [
    'Break the first packed line with a broad, deliberate greatsword sweep.',
    'Close on dense melee troops and clear space with a single wide slash.',
  ],
  [unit.greatswordVeteran]: [
    'Countercharge into an engaged line. The long slash hits harder against troops already attacking.',
    'Pursue shifting formations and cut down their middle ranks.',
  ],
  [unit.greatswordElite]: [
    'Fly over the line to strike one target. Archers can hit its unarmored body in flight, and it lands to recover when there is room.',
    'Chase down the densest part of a horde and cleave across several ranks.',
  ],
  [unit.legendary]: [
    'Ram a garrison to delay its next volley by up to 48 ticks. A ram interrupts a grounded enemy’s windup even when armor blocks all damage.',
    'Send the Maw into a crowd. Its wide bite slows surviving ground troops for a follow-up stroke.',
  ],
} satisfies Record<UnitId, readonly [string, string]>

export function unitJob(race: Race, id: UnitId): string {
  return jobs[id][Number(race === 'demons')]
}
