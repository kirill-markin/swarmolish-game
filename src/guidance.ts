import { unitCatalogs, unitFor, type UnitSlot } from './content/units.ts'
import { races } from './content/races.ts'
import { repairAllowance, supportingTower } from './simulation/support.ts'
import type { Badge } from './rendering/sheet.ts'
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

type Hint = { action: string, detail: string, kind?: Badge }

export const lineHint: Hint = { action: 'Draw a line of soldiers', detail: '' }
export const eraserHint: Hint = { action: 'Drag to erase troops', detail: 'Select a troop to summon again' }

export function battleHint(level: Level, frame: GameSnapshot | undefined, roster: readonly UnitSlot[],
  left: ReturnType<typeof objectives>): Hint {
  const { keeps, guards, barracks, hospital, workshop, arsenal, towers, watchtower } = left
  const fort = level.fort && frame?.hp[level.fort.keep] !== 0 ? level.fort : undefined
  const race = level.playerRace ?? 'humans'
  const ranged = roster.find(id => unitFor(race, id).line === 'ranged')
  const bows = ranged !== undefined
  const archer = ranged === undefined ? '' : unitFor(race, ranged).name
  const { frontline, starter } = unitCatalogs[race].opening
  const melee = unitFor(race, roster.includes(frontline) ? frontline : starter).name
  const hp = frame?.hp ?? [...level.buildings, ...level.towers].map(site => site.maxHp)
  if (arsenal && level.guards.some((home, i) => {
    const guard = frame?.guards[i]
    if (guard?.hp) return supportingTower(level, hp, 'arsenal', guard) >= 0
    const available = home.reserveFor === undefined ? !frame : hp[level.buildings.length + home.reserveFor]
    return available && supportingTower(level, hp, 'arsenal', home) >= 0
  })) {
    return { kind: 'arsenal', action: 'Destroy the arsenal', detail: 'Nearby guards strike faster' }
  }
  if (barracks) return { kind: 'barracks', action: 'Raze the barracks', detail: 'Stop reinforcements and weaken nearby attacks' }
  if (hospital && level.guards.some((home, i) =>
    (frame ? frame.guards[i].hp : home.reserveFor === undefined)
    && supportingTower(level, hp, 'hospital', frame?.guards[i] ?? home) >= 0)) {
    return { kind: 'hospital', action: 'Destroy the hospital', detail: 'Its medics heal nearby guards' }
  }
  if (workshop) {
    const sites = [...level.buildings, ...level.towers]
    if (sites.some((site, i) => hp[i] && (frame?.repairBudget[i] ?? repairAllowance(site)) > 0
      && supportingTower(level, hp, 'workshop', site) >= 0)) {
      return { kind: 'workshop', action: 'Destroy the workshop', detail: 'Cut off nearby repairs' }
    }
  }
  if (arsenal) return { kind: 'arsenal', action: 'Destroy the arsenal', detail: 'Draw troops beside it' }
  if (workshop) return { kind: 'workshop', action: 'Destroy the workshop', detail: 'Draw troops beside it' }
  if (hospital) return { kind: 'hospital', action: 'Destroy the hospital', detail: 'Draw troops beside it' }
  if (towers) return {
    action: 'Draw melee troops inside the white ring',
    detail: fort ? 'Silence the tower before the siege' : 'The tower can’t aim that close',
  }
  const specialist = (['menagerie', 'aviary', 'stables'] as const).find(kind => left[kind])
  if (specialist) return {
    kind: 'barracks',
    action: 'Destroy the ' + races[level.race].buildings[specialist].toLowerCase(),
    detail: 'Cut off its reinforcements',
  }
  if (watchtower) return { kind: 'watchtower', action: 'Swarm the watchtower', detail: 'One arrow fells a soldier. Come from all sides' }
  if (fort?.moat) return {
    action: 'Cross the bridge',
    detail: fort.moat !== 'full' ? `Melee troops can breach the ${fort.moat} flank`
      : bows ? 'Fire through the gate from the bridge' : 'Draw melee troops by the gate',
  }
  if (fort) return { action: 'Try the gate or a flank', detail: 'Ordinary troops break through walls slowly' }
  if (level.number === 2 && guards && bows) return { action: `Draw a line with ${archer}`, detail: 'Stay outside the sword’s reach' }
  if (level.number === 6 && bows && keeps) return { action: `Lead with ${melee}`, detail: `Draw ${archer} behind them` }
  if (guards) return { action: 'Surround the guard' + (guards > 1 ? 's' : ''), detail: 'Draw from opposite sides' }
  return { action: frame?.casualties ? 'Draw reinforcements' : 'Draw your army', detail: 'Destroy every building' }
}
