import { workerJob, type Race } from './races.ts'
import { unit, type UnitId } from './units.ts'

const jobs = {
  [unit.infantry]: [
    'Infantry favor nearby enemies already attacking, intercepting them before they reach the rest of the line.',
    'A Cinderblade doubles its melee damage when it strikes a troop from behind.',
  ],
  [unit.archer]: [
    'An Archer draws its first shot sooner when it runs into range.',
    'Ashbow arrows can briefly slow running troops, even through Aegis. Troops that can fly ignore the slow even after landing.',
  ],
  [unit.infantryVeteran]: [
    'A Bridge Warden takes roughly half damage from arrows in front while idle or attacking. A shield flashes on a braced hit.',
    'A Clinker Mauler interrupts a grounded enemy during its windup. An orange flash marks the stagger.',
  ],
  [unit.archerVeteran]: [
    'Outranges ordinary bows. At an edge-to-edge gap of 72 px or less, the Longbow draws its first shot sooner.',
    'A close volley can hit a second nearby target. Both targets must be on the ground or both airborne.',
  ],
  [unit.medic]: [
    'Keep wounded front-line allies fighting from a short distance.',
    'Follow fast allies and patch their wounds at close range.',
  ],
  [unit.infantryElite]: [
    'A Pavise Captain intercepts arrows aimed at nearby grounded allies behind its shield. Look for a shield flash on the Captain.',
    'A damaging blow from a Kiln Breaker exposes a troop with a pink flash. Follow-up troop attacks deal extra damage while the mark lasts.',
  ],
  [unit.archerElite]: [
    'A bolt can pierce one more target lined up behind the first. Both targets must be on the ground or both airborne.',
    'The shot bursts where it lands, briefly slowing nearby troops, even if the intended target falls. Troops that can fly ignore the slow even after landing.',
  ],
  [unit.engineer]: [
    'Open breaches in brick and stone with a portable screw ram. Armored troops are immune to the ram, and a garrison arrow can fell its crew.',
    'Drills through brick and stone. Armored troops are immune to the drill, and a garrison arrow can fell its crew.',
  ],
  [unit.fast]: [
    'Leave room for the tip of the lance. From a gap of at least 7 units its first thrust lands sooner.',
    'Send Jackals after other troops draw blood. They favor nearby enemies at half health or lower.',
  ],
  [unit.flier]: [
    'Crosses terrain barriers in flight and lands on clear ground to shoot.',
    'Crosses obstacles in flight and lands on clear ground to claw its target.',
  ],
  [unit.greatsword]: [
    'A foot soldier with a broad, deliberate sweep. The marked circle shows where it will hit once the Squire commits.',
    'A heavy forward slash clears space in a packed ground formation. The marked circle shows where it will land.',
  ],
  [unit.greatswordVeteran]: [
    'A mounted sweep reaches farther ahead. It hits harder against troops already attacking when the blow lands.',
    'Send a Hellguard into an active fight. Its narrow, longer-reaching sweep deals double damage to troops already attacking when it lands.',
  ],
  [unit.greatswordElite]: [
    'Flies over the line to strike one target, then lands during recovery if there is room. Ordinary bows hit its light body at full strength.',
    'Commit a Pit Sovereign against a grounded armored target. Its slow strike hits one enemy, dealing triple the damage it deals to light troops. It cannot breach walls.',
  ],
  [unit.legendary]: [
    'Rams through masonry and briefly suppresses new garrison shots. It can interrupt a grounded enemy’s windup even when armor blocks all damage.',
    'A wide bite briefly slows survivors so the next stroke can reach them. Troops that can fly ignore the slow even after landing.',
  ],
} satisfies Record<Exclude<UnitId, typeof unit.worker>, readonly [string, string]>

export function unitJob(race: Race, id: UnitId): string {
  return id === unit.worker ? workerJob(race) : jobs[id][Number(race === 'demons')]
}
