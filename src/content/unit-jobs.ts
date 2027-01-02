import type { Race } from './races.ts'
import { unitFor, type UnitSlot } from './units.ts'
import { jobs } from '../locale/en/recruits.ts'

export function unitJob(race: Race, id: UnitSlot): string {
  return jobs[unitFor(race, id).contentId]
}
