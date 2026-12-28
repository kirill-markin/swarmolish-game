import { fireArrowBurn, resolveDamage } from './content/matchups.ts'
import { unit, unitFor, wallAttack } from './content/units.ts'
import { races } from './content/races.ts'
import type { armyFor } from './progression.ts'
import { repairAllowance, supportingTower } from './simulation/support.ts'
import type { objectives } from './battle-counts.ts'
import type { Hint } from './battle-objectives.ts'
import { fortMaterial, siteMaterial, type GameSnapshot, type Level } from './world.ts'

export function supportAdviceChanged(previous: GameSnapshot | undefined, frame: GameSnapshot): boolean {
  if (!previous) return false
  // The enemy-count check already refreshes advice when a source is destroyed.
  return frame.repairBudget.some((budget, i) => !budget && previous.repairBudget[i])
    || frame.siteEffects?.some(({ kind, site }) => (kind === 'charge' || kind === 'spentCharge')
      && !previous.siteEffects?.some(effect => effect.site === site && effect.kind === kind)) === true
}

export function battleHint(level: Level, frame: GameSnapshot | undefined, army: ReturnType<typeof armyFor>,
  left: ReturnType<typeof objectives>): Hint | undefined {
  const { keeps, guards, barracks, hospital, workshop, arsenal, towers, watchtower } = left
  const fort = level.fort && frame?.hp[level.fort.keep] !== 0 ? level.fort : undefined
  const { playerRace: race, roster, abilities } = army
  const ranged = roster.find(id => unitFor(race, id).line === 'ranged')
  const bows = ranged !== undefined
  const archer = ranged === undefined ? '' : unitFor(race, ranged).name
  const melee = unitFor(race, roster.includes(unit.infantry) ? unit.infantry : unit.worker).name
  const siege = unitFor(race, unit.engineer).name
  const hp = frame?.hp ?? [...level.buildings, ...level.towers].map(site => site.maxHp)

  function towerAttacker(kind: 'bombard' | 'watchtower') {
    const offset = level.buildings.length
    const index = level.towers.findIndex((tower, i) => (tower.kind ?? 'bombard') === kind && hp[offset + i] > 0)
    const material = siteMaterial(level, offset + index)
    if (material === 'wood') return melee
    if (roster.includes(unit.engineer)) return siege
    const counter = roster.map(id => unitFor(race, id)).find(({ powers: [power] }) =>
      power.shape !== 'heal' && resolveDamage(power, material, {}) > 0)
    return counter?.name
  }
  const siteEffects = frame?.siteEffects
  const charge = arsenal && (siteEffects?.some(effect => effect.kind === 'charge') || level.guards.some((home, i) => {
    const guard = frame?.guards[i]
    const available = guard?.hp || (home.reserveFor === undefined ? !frame : hp[level.buildings.length + home.reserveFor])
    return available && supportingTower(level, hp, 'arsenal', guard?.hp ? guard : home, tower =>
      !siteEffects?.some(effect => effect.kind === 'spentCharge' && effect.site === level.buildings.length + tower)) >= 0
  }))
  if (charge) {
    return { kind: 'arsenal', action: 'Destroy the arsenal', detail: 'A charged guard recovers faster between attacks' }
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
  if (towers) {
    const attacker = towerAttacker('bombard')
    return {
      action: attacker ? `Draw ${attacker} inside the white ring` : `Recruit ${siege} to break the tower`,
      detail: 'The tower can’t aim inside the white ring',
    }
  }
  const specialist = (['menagerie', 'aviary', 'stables'] as const).find(kind => left[kind])
  if (specialist) return {
    kind: 'barracks',
    action: 'Destroy the ' + races[level.race].buildings[specialist].toLowerCase(),
    detail: 'Cut off its reinforcements',
  }
  if (watchtower) {
    const attacker = towerAttacker('watchtower')
    return {
      kind: 'watchtower',
      action: attacker ? `Draw ${attacker} against the watchtower` : `Recruit ${siege} to break the watchtower`,
      detail: 'Come from all sides. One arrow can fell a soldier',
    }
  }
  if (fort) {
    const troops = roster.map(id => unitFor(race, id))
    const wall = { wall: fortMaterial(fort, 'rampart') }
    const breacher = troops.find(spec => {
      const attack = wallAttack(spec)
      return attack && resolveDamage(attack, wall, {}) > 0
    })
    if (fort.moat && fort.moat !== 'full' && breacher) return {
      action: 'Cross the bridge', detail: `${breacher.name} can also breach the ${fort.moat} flank`,
    }
    if (!fort.moat && breacher) return {
      action: 'Try the gate or a flank', detail: `${breacher.name} can damage the rampart`,
    }
    const material = siteMaterial(level, fort.keep)
    const fire = abilities.has('fireArrows')
    const marksman = troops.find(({ powers: [power] }) => power.shape === 'arrow' &&
      (fireArrowBurn(power, material, fire) || resolveDamage(power, material, {}) > 0))
    const detail = marksman
      ? fireArrowBurn(marksman.powers[0], material, fire)
        ? 'Use Fire Arrows through the gate to burn the wooden keep'
        : `Shoot through the gate with ${marksman.name}`
      : material === 'wood' ? 'Draw melee troops by the gate' : `Use siege troops against the ${material} keep`
    return { action: fort.moat ? 'Cross the bridge' : 'Use the gate', detail }
  }
  if (level.number === 2 && guards && bows) return { action: `Draw a line with ${archer}`, detail: 'Stay outside the sword’s reach' }
  if (level.number === 6 && keeps) {
    const masonry = level.buildings.some((_, i) => hp[i] > 0 && siteMaterial(level, i) !== 'wood')
    if (masonry && roster.includes(unit.engineer)) return {
      action: `Draw ${siege}`, detail: 'Siege crews can break masonry',
    }
    if (!masonry && bows) return { action: `Lead with ${melee}`, detail: `Draw ${archer} behind them` }
  }
  if (guards) return { action: 'Surround the guard' + (guards > 1 ? 's' : ''), detail: 'Draw from opposite sides' }
}
