import { workerJob, type Race } from './races.ts'
import { unitCatalogs, unitFor, type RecruitContentId, type UnitSlot } from './units.ts'

const jobs: Readonly<Record<number, string>> = {
  10863: 'Infantry favor nearby enemies already attacking, intercepting them before they reach the rest of the line.',
  2172: 'A Cinderblade doubles its melee damage when it strikes a troop from behind.',
  15602: 'An Archer draws its first shot sooner when it runs into range.',
  9467: 'Ashbow arrows can briefly slow running troops, even through Aegis. Troops that can fly ignore the slow even after landing.',
  25633: 'A Bridge Warden takes roughly half damage from arrows in front while idle or attacking. A shield flashes on a braced hit.',
  38723: 'A Clinker Mauler interrupts a grounded enemy during its windup. An orange flash marks the stagger.',
  22558: 'Outranges ordinary bows. At an edge-to-edge gap of 72 px or less, the Longbow draws its first shot sooner.',
  48734: 'A close volley can hit a second nearby target. Both targets must be on the ground or both airborne.',
  61883: 'Keep wounded front-line allies fighting from a short distance.',
  17978: 'Follow fast allies and patch their wounds at close range.',
  34883: 'A Pavise Captain intercepts arrows aimed at nearby grounded allies behind its shield. Look for a shield flash on the Captain.',
  6804: 'A damaging blow from a Kiln Breaker exposes a troop with a pink flash. Follow-up troop attacks deal extra damage while the mark lasts.',
  51580: 'A bolt can pierce one more target lined up behind the first. Both targets must be on the ground or both airborne.',
  59492: 'The shot bursts where it lands, briefly slowing nearby troops, even if the intended target falls. Troops that can fly ignore the slow even after landing.',
  12834: 'Open breaches in stone and armored walls with a portable screw ram. Armored troops are immune to the ram, and a garrison arrow can fell its crew.',
  32273: 'Drills through stone and armored walls. Armored troops are immune to the drill, and a garrison arrow can fell its crew.',
  27681: 'Leave room for the tip of the lance. From a gap of at least 7 units its first thrust lands sooner.',
  40609: 'Send Jackals after other troops draw blood. They favor nearby enemies at half health or lower.',
  63995: 'Crosses terrain barriers in flight and lands on clear ground to shoot.',
  40796: 'Crosses obstacles in flight and lands on clear ground to claw its target.',
  42086: 'A foot soldier with a broad, deliberate sweep. The marked circle shows where it will hit once the Squire commits.',
  49744: 'A heavy forward slash clears space in a packed ground formation. The marked circle shows where it will land.',
  10685: 'A mounted sweep reaches farther ahead. It hits harder against troops already attacking when the blow lands.',
  20775: 'Send a Hellguard into an active fight. Its narrow, longer-reaching sweep deals double damage to troops already attacking when it lands.',
  54907: 'Flies over the line to strike one target, then lands during recovery if there is room. Ordinary bows hit its light body at full strength.',
  62685: 'Commit a Pit Sovereign against a grounded armored target. Its slow strike hits one enemy, dealing triple the damage it deals to light troops. It cannot breach walls.',
  23455: 'Rams through masonry and briefly suppresses new garrison shots. It can interrupt a grounded enemy’s windup even when armor blocks all damage.',
  10687: 'A wide bite briefly slows survivors so the next stroke can reach them. Troops that can fly ignore the slow even after landing.',
} satisfies Record<RecruitContentId, string>

export function unitJob(race: Race, id: UnitSlot): string {
  if (id === unitCatalogs[race].opening.starter) return workerJob(race)
  return jobs[unitFor(race, id).contentId]
}
