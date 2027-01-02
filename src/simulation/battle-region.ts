import type { BuildingCondition, GameSnapshot, Point, Tool } from '../world.ts'
import { deathCooldowns } from './demolition-cooldown.ts'
import type { SimulationFrame } from './worker.ts'
import type { UnitSlot } from '../content/units.ts'
import { closestOpenPoint } from '../town-relocation.ts'
import { engagementRadius, type createBattleHorde, type Summons } from './battle-horde.ts'
import { addCount } from '../battle-counts.ts'
import { pursuitRadius, stride } from '../world-core.ts'
import type { GameCommand, IdleTroop, Region } from './worker-protocol.ts'
import { advanceWorldMagic, castWorld, type Loadout } from './world-magic.ts'
import { createStroke } from './stroke.ts'

type Horde = ReturnType<typeof createBattleHorde>
type Encounter = { id: number, battle: Horde }
type District = Point & Encounter
type TransferSearch = { source: District, bounds: ReturnType<Horde['targetBounds']>[] }
type Entry = Region['add'][number]

// A neighboring battle can own soldiers standing on a new town's building plots.
function makeRoom(battle: Horde, town: Horde, dx: number, dy: number, extent: Point) {
  const { grid, units, bounds, canLand, relocate } = battle.military
  const local = battle === town
  if (!local && (Math.abs(dx) > bounds.width / 2 + extent.x || Math.abs(dy) > bounds.height / 2 + extent.y)) return
  for (let i = 0; i < battle.count * stride; i += stride) {
    const x = units[i], y = units[i + 1]
    if (!local && (Math.abs(x - dx) > extent.x || Math.abs(y - dy) > extent.y)) continue
    if (grid.inAir(i) || grid.transparent(i)) continue
    const radius = bounds.unitSpecs.player[units[i + 5] as UnitSlot]!.body.radius
    const width = bounds.width / 2 - radius, height = bounds.height / 2 - radius
    const p = { x: Math.max(-width, Math.min(width, x)), y: Math.max(-height, Math.min(height, y)) }
    const find = (crowded: boolean) => closestOpenPoint(p, radius, (u, v) => canLand(u, v, radius, i, crowded)
      && (local || Math.abs(u - dx) > extent.x + radius || Math.abs(v - dy) > extent.y + radius
        || town.military.canLand(u - dx, v - dy, radius, -1, crowded)))
    // Let crowd separation spread soldiers out if every nearby street is occupied.
    const destination = find(false) ?? find(true) ?? p
    if (destination.x !== x || destination.y !== y) relocate(i, destination.x, destination.y)
  }
}

function fromCountry({ slot, damage, hurtUntil }: IdleTroop, tick: number) {
  return { slot, flying: false, damage, hurtTicks: (hurtUntil ?? 0) - tick } as const
}

export function settleArmy(battle: Horde, origin: Point, troops: IdleTroop[], summons: Summons) {
  const { bounds } = battle.military
  makeRoom(battle, battle, 0, 0, { x: bounds.width / 2, y: bounds.height / 2 })
  const joined: number[] = []
  for (const troop of troops) {
    const { id, slot, x, y } = troop
    const point = { x: x - origin.x, y: y - origin.y }
    const radius = bounds.unitSpecs.player[slot]!.body.radius
    const soldier = fromCountry(troop, summons.tick)
    if (closestOpenPoint(point, radius, (x, y) => battle.arrive(x, y, soldier))) joined.push(id)
  }
  if (joined.length) addCount(summons.changes, 'army', joined.length)
  return joined
}

export function battleRegion(encounters: Map<number, Horde>, create: (entry: Entry, origin: Point) => Horde, summons: Summons, clearedSite?: number, loadout?: Loadout) {
  let active: District[] = []
  let visible: number | undefined
  let session = 0
  let regionRevision = 0
  const extents = new WeakMap<Horde, Point>()
  let stroke: ReturnType<typeof createStroke> | undefined
  let tool: Tool | undefined
  let checkpoint: number | undefined
  // A stale viewport command can arrive after the capture frame has been sent.
  // Keep ownership for this session, independently of the one-shot notification.
  const cleared = new Set<number>()
  if (clearedSite !== undefined) cleared.add(clearedSite)
  const won = new Set<number>()
  let departed = new Map<number, BuildingCondition>()
  let expanded = false

  function closest(x: number, y: number, gap: number, transfer?: TransferSearch) {
    let best: District | undefined
    for (let i = 0; i < active.length; i++) {
      const other = active[i]
      if (other === transfer?.source || other.battle.cleared || other.battle.town) continue
      const dx = x - other.x, dy = y - other.y
      if (transfer) {
        const b = transfer.bounds[i]
        // A negative gap can still win inside a target's footprint.
        const reach = Math.max(0, gap) + 1e-6
        if (dx < b.left - reach || dx > b.right + reach || dy < b.top - reach || dy > b.bottom + reach) continue
      }
      const distance = other.battle.targetGap(dx, dy)
      if (distance < gap) {
        best = other
        gap = distance
      }
    }
    return best
  }

  function nearestSite(x: number, y: number) {
    let best: District | undefined, distance = Infinity
    for (const other of active) {
      if (other.battle.cleared) continue
      const squared = (x - other.x) ** 2 + (y - other.y) ** 2
      if (squared < distance) {
        best = other
        distance = squared
      }
    }
    return best
  }

  function cast(command: Extract<GameCommand, { type: 'cast' }>) {
    if (!loadout) return false
    const { spell, target } = command
    const victim = spell === 'giantsFist' ? closest(target.x, target.y, Infinity)?.id : undefined
    return castWorld(summons, loadout, command, active, victim)
  }

  // A cell shares a destination only if every corner is in range and no other site
  // can win anywhere in the cell. Resolve contested cells and range edges exactly.
  function idleTargets() {
    const size = 96, reach = size * Math.SQRT1_2
    const cells = new Map<number, District | 'outside' | 'contested'>()
    return (x: number, y: number) => {
      const col = Math.floor(x / size), row = Math.floor(y / size)
      const key = row * 65536 + col
      let choice = cells.get(key)
      if (choice === undefined) {
        const cx = (col + .5) * size, cy = (row + .5) * size
        choice = 'outside'
        let first = Infinity, second = Infinity
        for (const other of active) {
          if (other.battle.cleared || other.battle.town) continue
          const gap = other.battle.targetGap(cx - other.x, cy - other.y, reach)
          if (gap < first) {
            second = first
            first = gap
            choice = other
          } else if (gap < second) second = gap
        }
        if (first < Infinity && (first + reach > engagementRadius || first + 2 * reach >= second)) choice = 'contested'
        cells.set(key, choice)
      }
      if (choice === 'outside') return
      return choice === 'contested' ? closest(x, y, Infinity) : choice
    }
  }

  function join(troops: IdleTroop[]) {
    const destination = idleTargets()
    const joined: number[] = []
    for (const troop of troops) {
      const { id, x, y } = troop
      const next = destination(x, y)
      if (!next || !next.battle.arrive(x - next.x, y - next.y, fromCountry(troop, summons.tick))) continue
      joined.push(id)
      checkpoint = next.id
    }
    if (joined.length) addCount(summons.changes, 'army', joined.length)
    return joined
  }

  function erase({ x, y }: Point) {
    for (const d of active) d.battle.erase({ x: x - d.x, y: y - d.y })
  }

  function select(next: Tool) {
    tool = next
    stroke?.setEraser(next === 'eraser' ? erase : undefined)
    if (next !== 'eraser') for (const d of active) d.battle.select(next)
  }

  function detach(battle: Horde) {
    battle.barriers?.connect([])
    battle.connectNeighbors([])
  }

  function disconnect() {
    for (const { battle } of active) detach(battle)
  }

  function setSounds(enabled: boolean) {
    for (let i = 0; i < active.length; i++) active[i].battle.setSounds(enabled && (visible === undefined || i < visible))
  }

  function update({ sites, add, sessionId, revision, visible: shown }: Region, standalone?: Encounter) {
    regionRevision = revision
    session = sessionId
    visible = shown
    function depart({ id, battle }: Encounter) {
      if (sites.some(site => site.id === id)) return
      const condition = battle.condition()
      if (condition) departed.set(id, condition)
      detach(battle)
      if (!battle.touched || (battle.cleared && !battle.count)) encounters.delete(id)
    }
    if (standalone) {
      if (standalone.battle.cleared) recordVictory(standalone.id)
      depart(standalone)
    }
    for (const district of active) depart(district)
    if (departed.size) for (const { id } of sites) departed.delete(id)
    for (const entry of add) {
      const { id, level, captured } = entry
      loadout = { spells: level.spells, abilities: level.abilities, upgrades: level.upgrades }
      let battle = encounters.get(id)
      const location = sites.find(site => site.id === id)!
      if (!battle) {
        battle = create(entry, location)
        if (!level.town && !battle.cleared && (captured || cleared.has(id))) battle.settle()
        encounters.set(id, battle)
      } else {
        battle.equip(level, sessionId)
        if (entry.field) battle.expand(entry.field)
      }
      if (battle.cleared) cleared.add(id)
      battle.magic?.project(summons.worldMagic ?? [], location, id)
      extents.set(battle, { x: level.width / 2, y: level.height / 2 })
      stroke ??= createStroke(point => {
        const { x, y } = point
        const local = nearestSite(x, y)
        let destination = local?.battle.town ? local : closest(x, y, Infinity) ?? local
        // A far-ranging guardian can be closest even when its city's terrain cannot accept the stroke.
        if (destination?.battle.hunt && destination !== local) {
          const { width, height } = destination.battle.military.bounds
          if (Math.abs(x - destination.x) > width / 2 || Math.abs(y - destination.y) > height / 2) destination = local
        }
        if (!destination) return
        const { battle, id } = destination
        if (battle.spawn({ ...point, x: x - destination.x, y: y - destination.y })) checkpoint = id
      }, () => active[0]?.battle.brushWidth())
    }
    if (add.length) expanded = true
    active = sites.map(site => ({ ...site, battle: encounters.get(site.id)! }))
    const neighbors = active.toSorted((a, b) => a.id - b.id)
    for (const district of active) {
      // Troops can cross even when neither district has walls.
      district.battle.connectNeighbors(active.flatMap(other => {
        if (other === district) return []
        const x = other.x - district.x, y = other.y - district.y
        const a = district.battle.military.bounds, b = other.battle.military.bounds
        if (Math.abs(x) > (a.width + b.width) / 2 + pursuitRadius ||
          Math.abs(y) > (a.height + b.height) / 2 + pursuitRadius) return []
        return [{ military: other.battle.military, x, y }]
      }))
      const own = district.battle.barriers
      if (!own) continue
      const crop = extents.get(district.battle)!
      own.connect(neighbors.flatMap(other => {
        const barriers = other.battle.barriers
        if (!barriers || other === district || (!own.sections.length && !barriers.sections.length)) return []
        // An approach must reach the other crop for its gates or walls to affect this battle.
        const x = other.x - district.x, y = other.y - district.y
        const adjacent = extents.get(other.battle)!
        if (Math.abs(x) > crop.x + adjacent.x + pursuitRadius || Math.abs(y) > crop.y + adjacent.y + pursuitRadius) return []
        return [{ barriers, x, y }]
      }))
    }
    if (add.length) for (const town of active) {
      if (!town.battle.town) continue
      for (const other of active) {
        if (other === town || !other.battle.count || !add.some(d => d.id === town.id || d.id === other.id)) continue
        makeRoom(other.battle, town.battle, town.x - other.x, town.y - other.y, extents.get(town.battle)!)
      }
    }
    if (tool !== undefined) select(tool)
    return active[0]?.battle
  }

  function recordVictory(id: number) {
    cleared.add(id)
    won.add(id)
  }

  function advance() {
    advanceWorldMagic(summons)
    stroke?.hold()
    const refresh = expanded
    expanded = false
    for (const { battle } of active) battle.advanceMilitary()
    if (summons.wizardLife?.revivedAt === summons.tick) {
      for (const { battle } of active) {
        if (battle.cleared) continue
        battle.phoenix()
      }
    }
    // A patrol in the last district can defeat a defender in the first.
    for (const { id, battle } of active) {
      if (battle.cleared && !battle.town && !cleared.has(id)) recordVictory(id)
    }
    // Check doors after movement everywhere, then let residents yield to new recruits.
    for (const { battle } of active) battle.deploy()
    // Civilians can repair defenses and suffer attacks even outside the camera.
    for (let i = 0; i < active.length; i++) {
      const { battle } = active[i]
      if (visible === undefined || i < visible || battle.wartime || battle.count || battle.magic?.active) battle.advanceCivilians()
    }
    if (active.length < 2 || active.every(d => d.battle.cleared || d.battle.town) || !active.some(d => d.battle.count)) return
    const idle = idleTargets()
    const bounds = active.map(d => d.battle.targetBounds())
    for (const source of active) {
      if (!source.battle.count) continue
      const idleArmy = source.battle.cleared || source.battle.town
      if (idleArmy && !refresh && !won.has(source.id) && summons.tick % 8) continue
      const transfer = { source, bounds }
      source.battle.regroup((x, y, gap) => {
        const wx = source.x + x, wy = source.y + y
        // Keep a moving column committed when two targets are almost equidistant.
        const next = gap === Infinity ? idle(wx, wy) : closest(wx, wy, gap - 24, transfer)
        if (!next) return
        return soldier => {
          if (!next.battle.arrive(wx - next.x, wy - next.y, soldier)) return false
          if (idleArmy) checkpoint = next.id
          return true
        }
      }, summons.tick)
    }
  }

  // Keep the command clock and counters live without copying a distant army into the renderer.
  function background(): GameSnapshot | undefined {
    if (visible !== 0) return
    return {
      background: true, sessionId: session, tick: summons.tick, deployed: summons.deployed,
      castAt: summons.castAt, spawnReadyAt: summons.ready, deathCooldowns: deathCooldowns(summons, summons.tick),
      data: new Float32Array(0), deaths: new Float64Array(0), hits: 0, count: 0, erasedByBrush: 0,
      wartime: false, casualties: 0, rosterRevision: 0, hp: [], wallHp: [], burning: [], repairBudget: [],
      repairs: [], guards: [], heals: [], training: [], arrows: [], bolts: [], shells: [], effects: [], damage: [], erasures: [],
    }
  }

  function frame(snapshot: SimulationFrame, buffers: ArrayBuffer[], transfer: ArrayBuffer[]) {
    snapshot.regionRevision = regionRevision
    for (const { id, battle, x, y } of active) {
      if (!battle.hunt?.active) continue
      const level = battle.military.bounds
      const { width, height } = level.district ?? level
      const guard = battle.hunt.hunter
      if (Math.abs(guard.x) > width / 2 || Math.abs(guard.y) > height / 2) {
        (snapshot.roamingGuardians ??= []).push({ id, x: x + guard.x, y: y + guard.y })
      }
    }
    if (visible !== 0) snapshot.district = active[0]?.id
    snapshot.neighbors = active.slice(1, visible).map(({ battle, id }) => {
      const next = battle.snapshot(buffers.pop())
      next.summonTick = summons.tick
      transfer.push(next.data.buffer)
      if (next.deathPoses?.length) transfer.push(next.deathPoses.buffer)
      return { id, frame: next }
    })
    if (departed.size) {
      snapshot.departed = departed
      departed = new Map()
    }
    if (won.size) {
      snapshot.captures = [...won]
      won.clear()
    }
    snapshot.checkpoint = checkpoint
    checkpoint = undefined
  }

  return { update, disconnect, advance, frame, background, setSounds, select, join, cast, get stroke() { return stroke },
    get active() { return active } }
}
