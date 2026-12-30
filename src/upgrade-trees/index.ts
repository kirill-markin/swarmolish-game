import type { Race } from '../content/races.ts'
import type { UpgradeTree } from './definition.ts'
import { demons } from './demons.ts'
import { humans } from './humans.ts'

export const trees = { demons, humans } satisfies Record<Race, UpgradeTree>
