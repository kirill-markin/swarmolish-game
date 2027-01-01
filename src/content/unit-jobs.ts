import type { Race } from './races.ts'
import { unitCatalogs, unitFor, type UnitSlot } from './units.ts'
import { workerJob } from '../locale/en/content.ts'
import { jobs } from '../locale/en/recruits.ts'

export function unitJob(race: Race, id: UnitSlot): string {
  if (id === unitCatalogs[race].opening.starter) return workerJob(race)
  return jobs[unitFor(race, id).contentId]
}
