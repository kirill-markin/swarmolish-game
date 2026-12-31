import { fireArrowBurn, resolveDamage } from './content/matchups.ts'
import { unitCatalogs, unitFor, type UnitDefinition } from './content/units.ts'
import type { Support } from './content/buildings.ts'
import { materialFor, materialNames, type MaterialCombat } from './content/materials.ts'
import type { armyFor } from './progression.ts'
import { guardReceivesSupport, repairAllowance, supportingTower } from './simulation/support.ts'
import { supportBadge, type objectives } from './battle-counts.ts'
import type { Hint } from './battle-objectives.ts'
import { fortMaterial, siteMaterial, towerSpec, type GameSnapshot, type Level, type Point } from './world.ts'

export function supportAdviceChanged(previous: GameSnapshot | undefined, frame: GameSnapshot): boolean {
  if (!previous) return false
  // The enemy-count check already refreshes advice when a source is destroyed.
  return frame.wallRevision !== previous.wallRevision || frame.repairBudget.some((budget, i) => !budget && previous.repairBudget[i])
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
  const troops = roster.map(id => unitFor(race, id))
  const { frontline, starter } = unitCatalogs[race].opening
  const front = unitFor(race, roster.includes(frontline) ? frontline : starter)
  const melee = front.name
  const siege = unitCatalogs[race].order.find(spec => spec.line === 'engineer')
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
  const siteEffects = frame?.siteEffects
  const modifiers = { siegecraft: abilities.has('siegecraft'), deadeye: abilities.has('deadeye'), fury: army.spells.has('fury') }
  const fire = abilities.has('fireArrows')
  const direct = (power: UnitDefinition['powers'][number], material: MaterialCombat) =>
    power.shape !== 'heal' && resolveDamage(power, material, modifiers) > 0
  const canDamage = ({ powers }: UnitDefinition, material: MaterialCombat) =>
    powers.some(power => direct(power, material) || fireArrowBurn(power, material, fire))
  function towerAttacker(kind: 'bombard' | 'watchtower') {
    const offset = level.buildings.length
    const index = level.towers.findIndex((tower, i) => {
      const spec = towerSpec(level.race, tower)
      return hp[offset + i] && (kind === 'bombard' ? spec.bombard : spec.countsAs === kind)
    })
    if (index < 0) return
    const material = materialFor(siteMaterial(level, offset + index))
    if (roster.includes(front.slot) && front.powers.some(power => direct(power, material))) return melee
    return troops.find(spec => canDamage(spec, material))?.name
  }
  const sourceFor = (kind: Support['kind'], targets: readonly Point[]) => {
    for (const target of targets) {
      const source = supportingTower(level, hp, kind, target, i => kind !== 'recovery'
        || !siteEffects?.some(effect => effect.kind === 'spentCharge' && effect.site === level.buildings.length + i))
      if (source) return source.index
    }
  }
  const guardTargets = (kind: Exclude<Support['kind'], 'repair'>) => (frame?.guards ?? level.guards).flatMap<Point>((_, i) => {
    const guard = frame?.guards[i]
    const home = level.guards[guard?.template ?? i]
    if (!guardReceivesSupport(kind, home.creature)) return []
    if (guard?.hp) return [guard]
    if (guard?.template !== undefined) return []
    if (home.reserveFor === undefined) return frame ? [] : [home]
    return kind === 'recovery' && hp[level.buildings.length + home.reserveFor] ? [home] : []
  })
  if (level.cityWall && !frame?.cityWall?.breached) return {
    action: 'Attack a city gate', detail: level.cityWall.ward ? 'Each breach opens the adjoining district' : 'Break a gate or wall to draw troops inside the city',
  }
  if (arsenal) {
    const charge = siteEffects?.find(effect => effect.kind === 'charge')
    const index = charge ? charge.site - level.buildings.length : sourceFor('recovery', guardTargets('recovery'))
    if (index !== undefined) {
      const charged = towerSpec(level.race, level.towers[index]).tactic === 'charge'
      return supportHint('recovery', index, 'Destroy', charged ? 'A charged guard recovers faster between attacks' : 'Nearby guards strike faster')
    }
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
  if (towers) {
    const attacker = towerAttacker('bombard')
    return {
      action: attacker ? `Draw ${attacker} inside the white ring` : `Recruit ${siege?.name ?? 'siege troops'} to break the tower`,
      detail: 'The tower can’t aim inside the white ring',
    }
  }
  const specialist = active().find(site => site.placementOdds !== undefined)
  if (specialist) return {
    kind: 'barracks',
    action: 'Destroy the ' + specialist.name.toLowerCase(),
    detail: 'Cut off its reinforcements',
  }
  if (watchtower) {
    const attacker = towerAttacker('watchtower')
    return {
      kind: 'watchtower',
      action: attacker ? `Draw ${attacker} against the watchtower` : `Recruit ${siege?.name ?? 'siege troops'} to break the watchtower`,
      detail: 'Come from all sides. One arrow can fell a soldier',
    }
  }
  if (fort) {
    const wall = { wall: materialFor(fortMaterial(level.race, fort, 'rampart')) }
    const breacher = troops.find(spec => spec.movement.kind !== 'flight'
      && spec.powers.some(power => power.shape === 'single' && resolveDamage(power, wall, modifiers) > 0))
    if ((fort.moat === 'left' || fort.moat === 'right') && breacher) return {
      action: 'Cross the bridge', detail: `${breacher.name} can also breach the ${fort.moat} flank`,
    }
    if (!fort.moat && breacher) return {
      action: 'Try the gate or a flank', detail: `${breacher.name} can damage the rampart`,
    }
    const gate = frame?.keepGate
    if (gate?.hp !== 0) {
      if (gate?.breached) return { action: 'Use the breach', detail: 'Draw troops inside the walls' }
      return {
        action: 'Break the keep gate',
        detail: gate?.open === false ? 'Closed doors block arrows and ground troops' : 'The doors close when your troops approach',
      }
    }
    const material = materialFor(siteMaterial(level, fort.keep))
    const marksman = troops.find(({ powers }) => powers.some(power => power.shape === 'arrow' && direct(power, material)))
    const ignites = troops.some(({ powers }) => powers.some(power => fireArrowBurn(power, material, fire)))
    const attacker = roster.includes(front.slot) && canDamage(front, material) ? front
      : troops.find(spec => canDamage(spec, material))
    const appearance = material.art === 'wood' ? 'wooden' : materialNames[material.art].toLowerCase()
    const detail = marksman ? `Shoot through the gate with ${marksman.name}`
      : ignites ? `Use Fire Arrows through the gate to burn the ${appearance} keep`
        : attacker?.line === 'engineer' || !attacker ? `Use siege troops against the ${appearance} keep`
          : attacker === front ? 'Draw melee troops by the gate' : `Draw ${attacker.name} by the gate`
    return { action: fort.moat ? 'Cross the bridge' : 'Use the gate', detail }
  }
  if (level.number === 2 && guards && bows) return { action: `Draw a line with ${archer}`, detail: 'Stay outside the sword’s reach' }
  if (level.number === 6 && keeps) {
    const needsSiege = level.buildings.some((_, i) => {
      if (hp[i] <= 0) return false
      const material = materialFor(siteMaterial(level, i))
      return siege && canDamage(siege, material) && !troops.some(spec => spec !== siege && canDamage(spec, material))
    })
    if (needsSiege && siege && roster.includes(siege.slot)) return {
      action: `Draw ${siege.name}`, detail: 'Siege crews can break masonry',
    }
    if (!needsSiege && bows) return { action: `Lead with ${melee}`, detail: `Draw ${archer} behind them` }
  }
  if (guards) return { action: 'Surround the guard' + (guards > 1 ? 's' : ''), detail: 'Draw from opposite sides' }
}
