import type { RecruitContentId } from '../../content/units.ts'

type UnitId = RecruitContentId | 44593 | 18792

const roles: Readonly<Record<number, string>> = {
  44593: 'Melee swarm',
  10863: 'Frontline guard',
  15602: 'Long-range shooter',
  61883: 'Healer',
  10685: 'Shock cavalry',
  12834: 'Gate breaker',
  70341: 'Siege artillery',
  70342: 'Flying colossus',
  18792: 'Melee swarm',
  48734: 'Volley shooter',
  40609: 'Hunter',
  6804: 'Armor breaker',
  40796: 'Flying raider',
  32273: 'Siege bomber',
  10687: 'Swarm eater',
  70343: 'Fire colossus',
} satisfies Record<UnitId, string>

export function unitRole(contentId: number): string {
  const role = roles[contentId]
  if (!role) throw new RangeError(`Unknown unit role for content ID ${contentId}`)
  return role
}

export const jobs: Readonly<Record<number, string>> = {
  44593: 'Surround wooden buildings. Keep clear of soldiers.',
  10863: 'Face shields toward incoming arrows. Shots from the side can slip past.',
  15602: 'Shoot from behind shields, away from melee. Learn Fire Arrows to burn wooden buildings.',
  61883: 'Keep behind the front line to heal allies. Medics are unarmed.',
  10685: 'Leave room to charge armored foes and skewer unarmored troops in a line. Avoid tight gates.',
  12834: 'Break through stone under arrow fire. Guard the flanks against infantry.',
  70341: 'Lob stones over walls. Guard the crew against close attacks during the long reload.',
  70342: 'Wings shield allies. The blade leaves a healing path. Guard against archers on landing.',
  18792: 'Surround isolated troops and wooden buildings. Spread out to avoid area attacks.',
  48734: 'Use the fan of spines against crowds and fliers. Archers outrange it.',
  40609: 'Send the pack after wounded foes. Avoid fresh armored troops.',
  6804: 'Expose an armored foe for your swarm. The swing also hits unarmored troops in front.',
  40796: 'Fly over walls and dive on archers, healers or artillery. Harpies land to strike.',
  32273: 'Explodes on impact. Early death weakens the blast. Recall prevents it.',
  10687: 'Swallow small troops at narrow gates. Guard the Maw while it digests.',
  70343: 'Trample small foes and buildings. Nearby enemy deaths heal the giant. It turns slowly and locks aim during fire breath.',
} satisfies Record<UnitId, string>
