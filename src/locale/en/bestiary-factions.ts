import type { Race } from '../../content/races.ts'

export const factions = 'Factions'
export const recruitedAt = 'Recruited at'
export const tactics = {
  demons: 'Rush the front with Imps. Send Harpies over the walls to hunt archers.',
  humans: 'Keep Archers and Lantern Medics behind Shieldbearers. Use Catapults to fire over walls.',
} satisfies Record<Race, string>
