import { towerSpec, type GameSnapshot, type Level } from './world.ts'

export const supportBadge = { attack: 'barracks', heal: 'hospital', repair: 'workshop', recovery: 'arsenal' } as const

export function deployed(frame: GameSnapshot | undefined, reserve: number): number {
  return frame?.guards.reduce((count, guard, i) => guard.hp && (guard.template ?? i) === reserve ? count + 1 : count, 0) ?? 0
}

export function objectives(level: Level, frame: GameSnapshot | undefined) {
  const guards = frame
    ? frame.guards.filter(g => g.hp > 0).length
    : level.guards.filter(home => home.reserveFor === undefined).length
  const keeps = level.buildings.filter((_, i) => frame?.hp[i] !== 0).length
  const left = {
    keeps, guards, towers: 0, barracks: 0, hospital: 0, workshop: 0, arsenal: 0, watchtower: 0, house: 0,
    stables: 0, aviary: 0, menagerie: 0,
  }
  level.towers.forEach((tower, i) => {
    if (frame?.hp[i + level.buildings.length] === 0) return
    const { countsAs, support, bombard } = towerSpec(level.race, tower)
    if (support) left[supportBadge[support.kind]]++
    if (bombard) left.towers++
    if (countsAs) left[countsAs]++
  })
  return left
}
