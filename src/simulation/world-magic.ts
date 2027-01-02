import { fistImpactTick, isLegendary, spellCatalog, spellStats, spellStatus, type Spell } from '../content/spells.ts'
import { rank } from '../content/training.ts'
import { addCount } from '../battle-counts.ts'
import { freehandCount, freehandSpell } from '../freehand.ts'
import { fireballBurnTicks, fireballFlightTicks, fireballKnockback, fireballSplitTicks } from '../fireball.ts'
import type { MagicEffect, Point, Level } from '../world.ts'
import { alongPath, validSpellPath } from '../spell-path.ts'
import { inWizardRange } from '../wizard.ts'
import { stepMs } from '../world-core.ts'
import type { battleRegion } from './battle-region.ts'
import type { GameCommand } from './worker-protocol.ts'
import type { Summons, createBattleHorde } from './battle-horde.ts'

export type Loadout = Pick<Level, 'spells' | 'abilities' | 'upgrades'>
export type SpellField = MagicEffect & {
  stats: ReturnType<typeof spellStats>, power: number, origin: Point, strength: number, district?: number
}

// One charge schedules the entire effect, including delayed echoes and split impacts.
export function schedule(level: Loadout, clock: Summons['castAt'], now: number,
  kind: Spell, target: Point, end?: Point, path?: readonly Point[]) {
  if (!level.spells?.has(kind) || isLegendary(kind)) return
  const status = spellStatus(kind, !!level.abilities?.has('magicReserve'), clock[kind], now)
  if (status.charges <= 0) return
  const stats = spellStats(kind, level.upgrades)
  if (path && !validSpellPath(path, target, end, stats.distance)) return
  if (stats.distance && !path) {
    if (!end) return
    const dx = end.x - target.x, dy = end.y - target.y
    const distance = Math.hypot(dx, dy)
    if (!distance) return
    if (distance > stats.distance) {
      end = { x: target.x + dx * stats.distance / distance, y: target.y + dy * stats.distance / distance }
    }
    path = [target, end]
  }
  // Soul Harvest reads cast order because reserve charges backdate the cooldown clock.
  delete clock[kind]
  clock[kind] = status.spentAt
  const fields: SpellField[] = []
  function add(p: Point, tick: number, power: number, radius: number, end?: Point) {
    const burning = stats.burning && power >= .5 ? true : undefined
    const duration = kind === 'resurrection' ? 1 : burning ? 4 : stats.duration || .6
    fields.push({ x: p.x, y: p.y, origin: p, end, path, kind, stats, power, tick, until: tick + Math.round(duration * 1000 / stepMs),
      radius, strength: Math.ceil(stats.strength * power), burning })
  }
  function release(at: number, power: number) {
    if (kind === 'shockWave' && rank(level.upgrades, 'shockWave.radius')) {
      add(target, at, power, spellCatalog.shockWave.radius)
      add(target, at + Math.round(1000 / stepMs), power, stats.radius)
      return
    }
    add(target, at, power, stats.radius, kind === 'fireball' ? undefined : end)
    if (kind === 'arrowStorm' && rank(level.upgrades, 'arrowStorm.density')) {
      add(target, at + Math.round((stats.duration + .5) * 1000 / stepMs), power, stats.radius)
    }
    if (kind === 'giantsFist' && rank(level.upgrades, 'giantsFist.shockwave')) {
      const wave = { ...stats, duration: 0, knockback: 96, radius: 96 }
      fields.push({ x: target.x, y: target.y, origin: target, kind: 'shockWave', stats: wave, power, tick: at,
        until: at + Math.round(.6 * 1000 / stepMs), radius: wave.radius, strength: 1 })
    }
    if (!stats.split) return
    for (let j = 0; j < 3; j++) {
      const a = j * Math.PI * 2 / 3
      add({ x: target.x + Math.cos(a) * stats.radius, y: target.y + Math.sin(a) * stats.radius },
        at + fireballSplitTicks, power * .4, stats.radius * .6, target)
    }
  }
  const instant = kind === 'portal' || kind === 'iceWall' || kind === 'protectiveDome' || kind === 'resurrection'
  const flight = kind === 'fireball' ? fireballFlightTicks : 0
  release(now + (instant ? 0 : flight || 1), 1)
  if (level.abilities?.has('spellEcho') && spellCatalog[kind].tier === 'common') release(now + 12 + flight, .5)
  return fields
}

export function visibleFields(fields: readonly SpellField[], now: number) {
  const result: MagicEffect[] = []
  for (const field of fields) {
    if (!field.strength) continue
    // District brush previews only need local geometry for walls and portals.
    if (field.silent && field.kind !== 'portal' && field.kind !== 'iceWall') continue
    const { kind, x, y, radius, until, end, burning, silent } = field
    // Shock Front resolves with the punch in combat. Reveal its wave only when the fist touches down.
    const tick = kind === 'shockWave' && field.stats.duration === 0 ? fistImpactTick(field) : field.tick
    const flight = kind === 'fireball' ? end ? fireballSplitTicks : fireballFlightTicks : 0
    if (tick - flight > now) continue
    result.push({ kind, x, y, radius, tick, until, end, burning, silent, path: kind === 'iceWall' ? field.path : undefined })
  }
  return result
}

export function moveTornado(field: SpellField, age: number) {
  const t = age / (field.until - field.tick - 1)
  const point = alongPath(field.path ?? [field.origin, field.end!], field.stats.distance * t)
  field.x = point.x
  field.y = point.y
}

export function fireballPulse(field: SpellField, age: number, hit: NonNullable<Summons['onFireball']>) {
  if (!age || field.burning && age % fireballBurnTicks === 0) {
    const damage = Math.ceil((age ? 8 : field.stats.damage) * field.power)
    hit({ x: field.x, y: field.y }, field.radius, damage, age ? 0 : fireballKnockback * field.power)
  }
}

// The world clock keeps running between settlements. Only effects that interact with
// open-country troops need to send a pulse to the page. Districts resolve their own hits.
export function advanceWorldMagic(summons: Summons) {
  const fields = summons.worldMagic
  if (!fields?.length) return
  let write = 0
  for (const field of fields) {
    if (summons.tick >= field.until || !field.strength) continue
    fields[write++] = field
    const age = summons.tick - field.tick
    if (age < 0) continue
    if (field.kind === 'tornado') moveTornado(field, age)
    if (field.kind === 'fireball' && summons.onFireball) fireballPulse(field, age, summons.onFireball)
    if (field.kind === 'healing' && !age) summons.onHeal?.(field, field.radius, Math.ceil(field.stats.healing * field.power))
  }
  fields.length = write
}

type District = Point & { id: number, battle: ReturnType<typeof createBattleHorde> }
type Cast = Extract<GameCommand, { type: 'cast' }>

export function castSpell(command: Cast, summons: Summons, abilities: Level['abilities'], horde: District['battle'],
  region: ReturnType<typeof battleRegion> | undefined, site: number | undefined, origin: Point | undefined) {
  const { spell, target, end, path } = command
  const wizard = summons.wizard
  const reaches = (point: Point) => !wizard || inWizardRange(wizard, point, abilities) || summons.presence?.casts(point)
  if (!reaches(target) || end && !reaches(end) || path && !path.every(reaches)) return false
  const local = (p: Point) => origin ? { x: p.x - origin.x, y: p.y - origin.y } : p
  const accepted = region ? region.cast(command)
    : site !== undefined ? castWorld(summons, horde.loadout, command,
      [{ x: origin?.x ?? 0, y: origin?.y ?? 0, id: site, battle: horde }], site)
    : horde.cast(spell, local(target), end && local(end), path?.map(local))
  if (accepted && path && freehandSpell(spell)) addCount(summons.changes, freehandCount(spell), 1)
  return accepted
}

export function castWorld(summons: Summons, level: Loadout, command: Cast,
  districts: readonly District[], victim?: number) {
  const { spell, target, end, path } = command
  const created = schedule(level, summons.castAt, summons.tick, spell, target, end, path)
  if (!created) return false
  const pool = { remaining: created[0].stats.count }
  // Giant's Fist picks a single victim. Even a miss still lands at the selected point.
  for (const field of created) if (field.kind === 'giantsFist') field.district = victim
  summons.worldMagic ??= []
  summons.worldMagic.push(...created)
  for (const district of districts) {
    district.battle.magic?.project(created, district, district.id, pool)
  }
  return true
}
