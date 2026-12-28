import type { GameSnapshot, Level } from './world.ts'

export function objectives(level: Level, frame: GameSnapshot | undefined) {
  const guards = frame
    ? frame.guards.filter(g => g.hp > 0).length
    : level.guards.filter(home => home.reserveFor === undefined).length
  const keeps = level.buildings.filter((_, i) => frame?.hp[i] !== 0).length
  const left = {
    keeps, guards, towers: 0, barracks: 0, hospital: 0, workshop: 0, arsenal: 0, watchtower: 0, house: 0,
    stables: 0, aviary: 0, menagerie: 0,
  }
  level.towers.forEach(({ kind }, i) => {
    if (frame?.hp[i + level.buildings.length] !== 0) left[kind === 'mill' ? 'house' : kind ?? 'towers']++
  })
  return left
}
