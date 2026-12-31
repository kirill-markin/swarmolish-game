import { workerJob, type Race } from './races.ts'
import { unitCatalogs, unitFor, type RecruitContentId, type UnitSlot } from './units.ts'

const jobs: Readonly<Record<number, string>> = {
  10863: 'Face a line of shields toward incoming arrows to protect allies behind it. Flanking fire can slip past.',
  15602: 'Shoot light troops and fliers from behind a shield line. Keep enemies outside minimum range. Fire Arrows can ignite wooden buildings.',
  61883: 'Heal wounded allies from cover. A lone medic cannot fight back.',
  10685: 'Leave room for a mounted charge into armored troops. Tight gates and crowded streets rob the lance of its impact.',
  12834: 'Breach stone walls and gates under fire. Send an escort to keep infantry off the flanks.',
  70341: 'Lob stones over intact walls to demolish buildings. Protect the crew during the long reload and cover its blind spot.',
  70342: 'Soar over rooftops and shield allies under six wings. The sword strikes a line and leaves healing ground. On landing the wings fold, exposing the Judge to archers.',
  48734: 'Fire a fan of spines through packed troops or intercept fliers. Human archers outrange the fan and armor resists it.',
  40609: 'Unleash the pack on wounded enemies after the first wave. Fresh armored troops can hold them off.',
  6804: 'Crack armor and expose a target to the next wave. Ranged troops can outrun this slow bruiser.',
  40796: 'Fly over a wall and dive on archers, healers or artillery. Harpies land to attack and cannot break stone.',
  32273: 'Sacrifice a wave at a wall, gate or building to blast a breach. Early kills weaken the explosion. Recall produces no blast.',
  10687: 'Swallow small troops at a choke point. Large enemies cannot be swallowed. Guard a full Maw while it digests.',
  70343: 'Step over walls, crushing small enemies and buildings underfoot. Feed on enemy deaths. The giant turns slowly and commits to one direction while breathing fire.',
} satisfies Record<RecruitContentId, string>

export function unitJob(race: Race, id: UnitSlot): string {
  if (id === unitCatalogs[race].opening.starter) return workerJob(race)
  return jobs[unitFor(race, id).contentId]
}
