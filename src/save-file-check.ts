import { invalidSave, object, whole } from './campaign-codec.ts'
import type { UnitSlot } from './content/units.ts'
import { spellCatalog, spellStats } from './content/spells.ts'
import { identity } from './generation/campaign-base.ts'
import { openingSize, worldVersion } from './generation/opening-level.ts'
import { ordinaryTownCapacity } from './generation/town.ts'
import { materializeWorld, planWorld } from './generation/world-network.ts'
import { applyTown, approachGround, worldDistrict } from './generation/world-settlements.ts'
import { validateBattleHeader } from './live-save.ts'
import { armyFor, spellIds } from './progression.ts'
import { restoreBattleArena } from './restore-battle-checkpoint.ts'
import type { SaveData } from './save-file-codec.ts'
import { createBattleHorde, extendField, type SavedHorde, type Summons } from './simulation/battle-horde.ts'
import { resolveBattleInput } from './simulation/battle-input.ts'
import * as defenses from './simulation/defenses.ts'
import type { SpellField } from './simulation/world-magic.ts'
import { maxSpellPoints, validSpellPath } from './spell-path.ts'
import { wizardHealthLimit } from './wizard.ts'
import type { Point } from './world.ts'

function point(p: Point) {
  return p && Number.isFinite(p.x) && Math.abs(p.x) <= 200000 && Number.isFinite(p.y) && Math.abs(p.y) <= 200000
}

function validField(field: SpellField) {
  return point(field) && point(field.origin) && Object.hasOwn(spellIds, field.kind) && object(field.stats)
    && Number.isFinite(field.radius) && Number.isFinite(field.tick) && Number.isFinite(field.until)
    && Number.isFinite(field.strength) && Number.isFinite(field.power)
    && (field.kind !== 'iceWall' || field.radius > 0 && field.radius <= spellCatalog.iceWall.radius)
    && (field.path === undefined || (field.kind === 'iceWall' || field.kind === 'tornado')
      && Array.isArray(field.path) && field.path.length <= maxSpellPoints && field.path.every(point)
      && Number.isFinite(field.stats.distance) && field.stats.distance <= spellStats(field.kind, { 'iceWall.length': 1, 'tornado.distance': 1 }).distance
      && validSpellPath(field.path, field.origin, field.end, field.stats.distance))
    && (field.end === undefined ? field.kind !== 'tornado' && field.kind !== 'iceWall' : point(field.end))
}

function checkTroops(saved: SavedHorde) {
  if (!(saved.health instanceof Float32Array) || !(saved.units instanceof Float32Array)
    || !(saved.troopIds instanceof Int32Array) || !(saved.handles instanceof Int32Array)
    || !(saved.targets instanceof Int32Array) || !(saved.movement instanceof Int8Array)
    || !(saved.shields instanceof Uint8Array) || !(saved.turnTicks instanceof Int8Array)
    || !(saved.marchFacing instanceof Float32Array) || !(saved.idlePosts.positions instanceof Float32Array)
    || !(saved.idlePosts.times instanceof Int32Array) || saved.idlePosts.positions.length % 2 !== 0
    || saved.idlePosts.positions.length > saved.health.length * 2 || saved.idlePosts.times.length !== saved.idlePosts.positions.length * 3
    || !(saved.mixedPowers instanceof Map) || !(saved.flights instanceof Map)
    || !whole(saved.hits, 0, Number.MAX_SAFE_INTEGER) || !whole(saved.casualties, 0, Number.MAX_SAFE_INTEGER)
    || !whole(saved.rosterRevision, 0, Number.MAX_SAFE_INTEGER) || !whole(saved.nextHandle, Number.MIN_SAFE_INTEGER, -1)
    || !whole(saved.rallyUntil, 0, Number.MAX_SAFE_INTEGER) || !whole(saved.width, 1, Number.MAX_SAFE_INTEGER)
    || (saved.magic && (!(saved.magic.revived instanceof Map) || !saved.magic.fields.every(validField)))
    || !whole(saved.dismissed, 0, saved.health.length)
    || saved.health.reduce((n, hp) => n + Number(hp === 0), 0) !== saved.dismissed
    || typeof saved.cleared !== 'boolean' || typeof saved.awaitingRaid !== 'boolean') {
    invalidSave('Invalid saved troop formation.')
  }
}

export function checkSave({ campaign, live }: SaveData) {
  const { seed, layout, mode, battle, battleArena, scars } = campaign
  const checkpoint = battle && identity(battle.col, battle.row)
  const arena = battleArena && restoreBattleArena(battleArena)
  const plan = planWorld(seed, layout, { mode })
  const sites = new Map(plan.sites.map(site => [site.id, site]))
  if ((checkpoint !== null && !sites.has(checkpoint)) || campaign.owned.some(({ col, row }) => !sites.has(identity(col, row)))) {
    invalidSave('A saved settlement is missing from this world.')
  }
  const world = materializeWorld({ ...plan, scars })
  const army = armyFor(campaign.rewards, campaign.towns)
  for (const town of campaign.towns ?? []) {
    const site = sites.get(town.id)
    if (!site) invalidSave('A rebuilt settlement is missing from this world.')
    if (town.level > ordinaryTownCapacity(site) && !army.abilities.has('metropolis')) invalidSave('Saved town exceeds its growth limit.')
    applyTown(world, site, town)
  }
  if (!live) return
  validateBattleHeader(live)
  const { country, simulation } = live
  const { encounters, wizard, wizardLife, worldMagic, ready } = simulation
  if (campaign.wizardHp === 0 || !(encounters instanceof Map) || encounters.size !== simulation.sites.length
    || new Set(simulation.sites).size !== encounters.size || !object(ready)
    || Object.values(ready).some(tick => !whole(tick, 0, Number.MAX_SAFE_INTEGER))) {
    invalidSave('Invalid campaign battle data.')
  }
  if (wizard !== undefined && !point(wizard) || wizardLife !== undefined && (!whole(wizardLife.hp, 1, wizardHealthLimit)
    || !Number.isFinite(wizardLife.recoverAt) || typeof wizardLife.vulnerable !== 'boolean')) invalidSave('Invalid saved wizard.')
  if (worldMagic !== undefined && (!Array.isArray(worldMagic) || !worldMagic.every(validField))) {
    invalidSave('Invalid world spell.')
  }
  if (country.length % 6 || !country.every(Number.isFinite)) invalidSave('Invalid open-country formation.')
  for (let i = 0; i < country.length; i += 6) {
    if (!army.unitRanks[country[i + 2] as UnitSlot] || !whole(country[i + 5], 0, Number.MAX_SAFE_INTEGER)) {
      invalidSave('Invalid open-country soldier.')
    }
  }

  // Rehearse a real restore for every district, including sleeping battles, before replacing any local data.
  const recorded = arena?.terrain && checkpoint !== null ? { ...arena, id: checkpoint, terrain: arena.terrain } : undefined
  const summons: Summons = { ...simulation, changes: new Map(), deployed: {}, reserved: {} }
  const rings = scars?.filter(s => s.ring || s.front).length ?? 0
  let alive = 0
  simulation.conditions = new Map()
  for (const id of simulation.sites) {
    const site = sites.get(id)
    const saved = encounters.get(id)
    if (!site || !saved) invalidSave('Missing saved district.')
    checkTroops(saved)
    if (!whole(saved.ringsApplied ?? 0, 0, rings)) invalidSave('Invalid saved impact count.')
    const level = id === checkpoint && arena ? arena : world.impacts.lost.has(id)
      ? { seed: site.seed, race: site.race, biome: site.biome, version: worldVersion, number: 1, ...openingSize,
          buildings: [], towers: [], guards: [], reserveTicks: [] }
      : worldDistrict(world, site, true, recorded)
    const input = { ...resolveBattleInput({ ...level, ...army }, army.roster), roaming: true }
    const field = saved.width > level.width ? extendField(input, approachGround(world, site, level, recorded)) : input
    const district = createBattleHorde(field, 1, defenses, summons, site)
    district.restore(saved)
    alive += district.count
    const condition = district.condition()
    if (condition) simulation.conditions.set(id, condition)
  }
  if (alive !== simulation.army) invalidSave('The army count does not match the saved battles.')
}
