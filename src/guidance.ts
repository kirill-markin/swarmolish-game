import { unitCatalogs, unitFor, type UnitSlot } from './content/units.ts'
import type { Support } from './content/buildings.ts'
import { guardReceivesSupport, repairAllowance, supportingTower } from './simulation/support.ts'
import type { Badge } from './rendering/sheet.ts'
import { towerSpec, type GameSnapshot, type Level, type Point } from './world.ts'

const supportBadge = { attack: 'barracks', heal: 'hospital', repair: 'workshop', recovery: 'arsenal' } as const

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
  const active = () => level.towers.flatMap((tower, i) =>
    hp[level.buildings.length + i] ? [towerSpec(level.race, tower)] : [])
  const supportHint = (kind: Support['kind'], index: number, verb: string, detail: string): Hint => ({
    kind: supportBadge[kind], action: verb + ' the ' + towerSpec(level.race, level.towers[index]).name.toLowerCase(), detail,
  })
  const fallback = (kind: Support['kind'], verb: string) => {
    const index = level.towers.findIndex((tower, i) =>
      hp[level.buildings.length + i] && towerSpec(level.race, tower).support?.kind === kind)
    return supportHint(kind, index, verb, 'Draw troops beside it')
  }
  const sourceFor = (kind: Support['kind'], targets: readonly Point[]) => {
    for (const target of targets) {
      const source = supportingTower(level, hp, kind, target)
      if (source) return source.index
    }
  }
  const guardTargets = (kind: Exclude<Support['kind'], 'repair'>) => level.guards.flatMap<Point>((home, i) => {
    if (!guardReceivesSupport(kind, home.creature)) return []
    const guard = frame?.guards[i]
    if (guard?.hp) return [guard]
    if (home.reserveFor === undefined) return frame ? [] : [home]
    return kind === 'recovery' && hp[level.buildings.length + home.reserveFor] ? [home] : []
  })
  if (arsenal) {
    const index = sourceFor('recovery', guardTargets('recovery'))
    if (index !== undefined) return supportHint('recovery', index, 'Destroy', 'Nearby guards strike faster')
  }
  if (barracks) {
    const index = sourceFor('attack', guardTargets('attack'))
    return index === undefined ? fallback('attack', 'Raze') : supportHint('attack', index, 'Raze', 'Weaken nearby attacks')
  }
  if (hospital) {
    const index = sourceFor('heal', guardTargets('heal'))
    if (index !== undefined) return supportHint('heal', index, 'Destroy', 'Cut off healing for nearby guards')
  }
  if (workshop) {
    const sites = [...level.buildings, ...level.towers]
      .filter((site, i) => hp[i] && (frame?.repairBudget[i] ?? repairAllowance(site)) > 0)
    const index = sourceFor('repair', sites)
    if (index !== undefined) return supportHint('repair', index, 'Destroy', 'Cut off nearby repairs')
  }
  if (arsenal) return fallback('recovery', 'Destroy')
  if (workshop) return fallback('repair', 'Destroy')
  if (hospital) return fallback('heal', 'Destroy')
  if (towers) return {
    action: 'Draw melee troops inside the white ring',
    detail: fort ? 'Silence the tower before the siege' : 'The tower can’t aim that close',
  }
  const specialist = active().find(site => site.placementOdds !== undefined)
  if (specialist) return {
    kind: 'barracks',
    action: 'Destroy the ' + specialist.name.toLowerCase(),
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
