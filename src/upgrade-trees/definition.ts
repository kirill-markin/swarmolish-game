import { unit, type PostRole } from '../content/units.ts'
import type { Ability, Reward, Spell, Upgrade } from '../progression.ts'
import type { Perk } from '../upgrade-previews.ts'

export type Point = readonly [x: number, y: number]
type Id = PostRole | Ability | Upgrade | Spell
type Pair = readonly [number, number]
type Four = readonly [number, number, number, number]
type Site = {
  id: Id
  at: Point
  from: readonly Id[]
  reward: Reward
  angles: Pair | Four
  mastery?: Pair
}
type PreviewSpell = {
  name: string
  icon: Perk[0]
  effect: string
  at: Point
  from: readonly Id[]
  angles: Four
}
export type UpgradeTree = {
  sites: readonly Site[]
  previews: readonly PreviewSpell[]
}

// Parents are alternatives, listed before their children. Coordinates and clockwise perk angles face right from the wizard before mirroring.
export const recruit = (id: PostRole, at: Point, from: Id[], angles: Four, mastery?: Pair): Site =>
  ({ id, at, from, angles, mastery, reward: { kind: 'unit', troop: unit[id] } })
export const skill = (id: Ability, at: Point, from: Id[], angles: Pair): Site =>
  ({ id, at, from, angles, reward: { kind: 'ability', id } })
export const train = (id: Upgrade, at: Point, from: Id[], angles: Pair): Site =>
  ({ id, at, from, angles, reward: { kind: 'training', id } })
export const spell = (id: Spell, at: Point, from: Id[], angles: Four): Site =>
  ({ id, at, from, angles, reward: { kind: 'spell', id } })
