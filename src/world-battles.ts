import { measurePath } from './spell-path.ts'
import { engagementRadius } from './simulation/engagement.ts'
import type { GuardianParcel, Kingdom, Location } from './generation/campaign.ts'
import type { createStrays } from './rendering/strays.ts'
import type { createScene } from './rendering/scene.ts'
import { loadSheet, loadUnits, type UnitSheet } from './rendering/sheets.ts'
import { resolveBattleInput } from './simulation/battle-input.ts'
import type { GameCommand } from './simulation/worker-save.ts'
import type { Region } from './simulation/worker-protocol.ts'
import { districtActivity } from './district-activity.ts'
import { spellStats, type Spell } from './content/spells.ts'
import type { armyFor } from './progression.ts'
import { isVictory, projection, pursuitRadius, stepMs, type Brush, type GameSnapshot, type Level, type Point, type Tool, type View } from './world.ts'

type Scene = ReturnType<typeof createScene>
type Battle = { site: Location, level: Level, ground: Level }
type District = Battle & { scenery: ImageBitmap }
type Sample = { point: Brush, tool: Tool, id: number | undefined, results?: MessagePort[] }
type Options = {
  world: Kingdom
  scene: Scene
  strays: ReturnType<typeof createStrays>
  owned: ReadonlyMap<number, Location>
  restoredLayouts: ReadonlyMap<number, Level>
  restoredMagic?: GameSnapshot['worldMagic']
  source: (site: Location) => Promise<Level>
  prepare: () => Promise<void>
  send: (cmd: GameCommand) => void
  tool: () => Tool | undefined
  changed: () => void
  checkpoint: (site: Location, arena: Level) => void
  capture: (site: Location) => void
  report: (error: Error) => void
}

export function districtFrame(snapshot: GameSnapshot | undefined, id: number) {
  return snapshot?.district === id ? snapshot : snapshot?.neighbors?.find(d => d.id === id)?.frame
}

export function createBattlefield({ world, scene, strays, owned, restoredLayouts, restoredMagic, source, prepare, send, tool, report, changed, capture, checkpoint }: Options) {
  const districts = new Map<number, District>()
  const pending = new Set<number>()
  const staged = new Map<number, Level>()
  const sheets = new Map<Level['race'], { scenery: ImageBitmap, units: UnitSheet } | undefined>()
  const inFlight = new Map<number, Battle[]>()
  let deferred = false
  const failed = new Set<number>()
  const failedSheets = new Set<Level['race']>()
  const layers = new Map<number, ReturnType<Scene['district']>>()
  let wanted: Location[] = []
  let active: Battle[] = []
  let guardians: { site: Location, parcel: GuardianParcel }[] = []
  let occupied: number[] | undefined
  let visible = 0
  let watching = false
  let activity: ReturnType<typeof districtActivity> | undefined
  let center: Point | undefined
  let captureCount = -1
  let strayVersion = -1
  let fighting: number[] = []
  let reserves: number[] = []
  let aroundFights = new Set<Location>()
  let patrols = new Set<Location>()
  const aroundWizard = new Set<Location>()
  const aroundTroops = new Set<Location>()
  const recent = new Map<Location, number>()
  let tick = 0
  let checkTroopsAt = 0
  let background = new Set<Location>()
  const hidden = new Map<number, Battle>()
  const preparing = new Map<number, Promise<Battle>>()
  let session = 0
  let revision = 0
  let generation = 0
  let equipped: ReturnType<typeof armyFor>
  let connected = false
  let starting = false
  let checkIdleAt = 0
  let queue: Sample[] = []
  let held: Sample | undefined
  let workerTool: Tool | undefined
  const byId = new Map(world.plan.sites.map(s => [s.id, s]))
  const order = new Map(world.plan.sites.map((s, i) => [s.id, i]))

  function stopWorker() {
    if (held) send({ type: 'stop' })
    held = undefined
  }

  function afterBrush(reply: MessagePort) {
    const last = queue.at(-1)
    if (last) (last.results ??= []).push(reply)
    else send({ type: 'brush-result', reply })
  }

  function cancel() {
    stopWorker()
    for (const sample of queue) sendResults(sample)
    queue = []
  }

  function cancelStroke() {
    while (queue.length && queue.at(-1)!.point.type !== 'up') queue.pop()
    if (!queue.length) stopWorker()
  }

  function endStroke() {
    // A stroke entering open country or switching tools can still be waiting for its last district.
    const last = queue.at(-1)
    if (!last) return stopWorker()
    if (last.point.type !== 'up') queue.push({ ...last, point: { ...last.point, type: 'up' } })
  }

  function reconcileStroke(ids: ReadonlySet<number>) {
    if (held?.id !== undefined && !ids.has(held.id)) stopWorker()
    if (queue.every(sample => sample.id === undefined || ids.has(sample.id))) return
    const samples = queue
    queue = []
    for (const sample of samples) {
      if (sample.id !== undefined && !ids.has(sample.id)) {
        endStroke()
        if (sample.results) for (const reply of sample.results) afterBrush(reply)
      } else queue.push(sample)
    }
  }

  function discardFailed() {
    if (!queue.length) return
    reconcileStroke(new Set(wanted.filter(site => !failed.has(site.id)).map(site => site.id)))
    if (connected && !deferred && queue.length) flush()
  }

  function useTool(next: Tool) {
    if (workerTool === next) return
    send({ type: 'select', tool: next })
    workerTool = next
  }

  function select(next: Tool) {
    const last = queue.at(-1)
    if (!last) {
      if (connected) useTool(next)
    } else if (last.point.type !== 'up' && last.tool !== next) {
      // A stationary move preserves spacing and resumes holds only after the tool switch.
      queue.push({ ...last, tool: next, point: { ...last.point, type: 'move' } })
    }
  }

  function dispatch(sample: Sample, pending: number) {
    const { point, tool } = sample
    useTool(tool)
    const action: Brush = !held && point.type === 'move' ? { ...point, type: 'down' } : point
    // A worker tick can land between any two messages in the replay.
    send(pending ? { ...action, suppressHold: true } : action)
    held = point.type === 'up' ? undefined : sample
  }

  function sendResults(sample: Sample) {
    if (sample.results) for (const reply of sample.results) send({ type: 'brush-result', reply })
  }

  function flush() {
    let count = 0
    for (const sample of queue) {
      if (held || sample.point.type !== 'up') {
        if (sample.id !== undefined && !districts.has(sample.id)) break
        dispatch(sample, queue.length - count - 1)
      }
      sendResults(sample)
      count++
    }
    queue.splice(0, count)
    if (queue.length) return
    const selected = tool()
    if (selected !== undefined) select(selected)
  }

  function nearest(point: Point) {
    let best = Infinity, result: Location | undefined
    for (const site of wanted) {
      if (owned.has(site.id) && !site.town) continue
      const x = point.x - site.x, y = point.y - site.y
      const { width, height } = districts.get(site.id)?.level ?? world.bounds(site)
      if (Math.abs(x) > width / 2 + pursuitRadius || Math.abs(y) > height / 2 + pursuitRadius) continue
      const distance = x * x + y * y
      if (distance < best) {
        best = distance
        result = site
      }
    }
    return result
  }

  function sample(point: Brush) {
    const id = nearest(point)?.id
    if (id !== undefined && failed.has(id)) return endStroke()
    const selected = tool()
    // Before the first region, the worker still interprets points in opening-battle coordinates.
    if (selected === undefined || (id === undefined && (!connected || selected !== 'eraser'))) return endStroke()
    const sample = { point, tool: selected, id }
    if (!queue.length) {
      if (!held && point.type === 'up') return
      if (!deferred && (id === undefined || districts.has(id))) return dispatch(sample, 0)
      if (held) send({ type: 'suppress-hold' })
    }
    queue.push(sample)
  }

  function trim() {
    if (districts.size <= 16) return
    const retained = new Set([...active, ...[...inFlight.values()].flat()])
    for (const [id, district] of districts) {
      if (!retained.has(district) && !wanted.includes(district.site)) districts.delete(id)
    }
  }

  function regionEntry(site: Location, level: Level, ground: Level, army: ReturnType<typeof armyFor>): Region['add'][number] {
    const input = resolveBattleInput({ ...level, ...army }, army.roster)
    const guardianTerritory = owned.has(site.id) ? undefined : world.guardianParcel(site)?.edges
    const { width, height, terrain } = ground
    const movement = terrain && { ...terrain, streets: level.terrain?.streets, world: undefined }
    return { id: site.id, captured: owned.has(site.id) && !level.town,
      level: { ...input, guardianTerritory, roaming: true, terrain: ground === level ? movement : undefined },
      field: ground !== level ? { width, height, terrain: movement } : undefined }
  }

  // Open-country troops stay on the page until the worker accepts their transfer.
  function observeGuardians() {
    const previous = occupied
    if (!guardians.length && !previous?.length) return
    const sites: number[] = []
    for (const { site, parcel } of guardians) {
      if (!owned.has(site.id) && strays.occupies(site, parcel)) sites.push(site.id)
    }
    if (previous?.length === sites.length && sites.every(id => previous.includes(id))) return
    occupied = sites
    send({ type: 'guardian-occupancy', sites })
  }

  function sync(immediate = false) {
    const ready: Battle[] = wanted.flatMap(site => districts.get(site.id) ?? [])
    // Camera priority can change every frame. Only the focus changes simulation order.
    const focus = ready[0]
    const showing = ready.length
    const visibleSites = new Set(ready.map(d => d.site.id))
    for (const site of background) {
      const battle = districts.get(site.id) ?? hidden.get(site.id)
      if (battle && !visibleSites.has(site.id)) ready.push(battle)
    }
    ready.sort((a, b) => Number(b === focus) - Number(a === focus)
      || Number(visibleSites.has(b.site.id)) - Number(visibleSites.has(a.site.id))
      || order.get(a.site.id)! - order.get(b.site.id)!)
    deferred = false
    // Spells need the world clock even in open country or while the first sheets load.
    const startInCountry = !connected && (immediate || equipped?.spells.size)
    if (!startInCountry && showing === visible && ready.length === active.length && ready.every((d, i) => d === active[i])) {
      if (queue.length) flush()
      return
    }
    // The worker can have three snapshots outstanding. Coalesce newer views until one returns.
    // A cast must follow its region update in the worker queue.
    if (!immediate && inFlight.size >= 3) {
      deferred = true
      trim()
      return
    }
    const add: Region['add'] = []
    for (const { site, level, ground } of ready) {
      if (active.some(d => d.site.id === site.id)) continue
      add.push(regionEntry(site, level, ground, equipped))
    }
    inFlight.set(++revision, active)
    active = ready
    visible = showing
    const sites = ready.map(({ site: { id, x, y } }) => ({ id, x, y }))
    if (add.length) checkIdleAt = 0
    send({ type: 'region', sites, add, sessionId: session, revision, visible })
    guardians = ready.flatMap(({ site }) => {
      const parcel = owned.has(site.id) ? undefined : world.guardianParcel(site)
      return parcel ? [{ site, parcel }] : []
    })
    observeGuardians()
    connected = true
    changed()
    flush()
  }

  // One continuation per faction, even if a download outlives many different views.
  async function loadArt(race: Level['race']) {
    sheets.set(race, undefined)
    try {
      const [scenery, units] = await Promise.all([loadSheet(race), loadUnits(race, false)])
      sheets.set(race, { scenery, units })
    } catch (error) {
      sheets.delete(race)
      let needed = false
      // A slow layout must not hold up the brush once its faction sheet has failed.
      for (const site of wanted) {
        const { id } = site
        if (districts.has(id) || (staged.get(id) ?? restoredLayouts.get(id) ?? site.town ?? site).race !== race) continue
        staged.delete(id)
        failed.add(id)
        needed = true
      }
      if (needed) {
        failedSheets.add(race)
        discardFailed()
        throw error
      }
    } finally {
      schedule()
    }
  }

  async function load(site: Location) {
    const { id } = site
    const started = generation
    pending.add(id)
    try {
      const ready = hidden.get(id)
      const level = ready?.level ?? staged.get(id) ?? (await Promise.all([source(site), prepare()]))[0]
      if (generation !== started || !wanted.includes(site)) return
      if (failedSheets.has(level.race)) {
        failed.add(id)
        return discardFailed()
      }
      const art = sheets.get(level.race)
      if (!art) {
        staged.set(id, level)
        if (!sheets.has(level.race)) void loadArt(level.race).catch(report)
        return
      }
      staged.delete(id)
      const field = ready?.ground ?? (owned.has(id) && !level.town ? undefined : await world.approach(site, level))
      const { scenery, units } = art
      while (wanted.includes(site)) {
        await new Promise(requestAnimationFrame)
        if (generation !== started || !wanted.includes(site)) return
        if (!scene.prepareSheet(scenery) || !scene.prepareUnits(units)) continue
        scene.setUnits(units)
        hidden.delete(id)
        districts.set(id, { site, level, ground: field ? { ...level, ...field } : level, scenery })
        sync()
        break
      }
    } catch (error) {
      failed.add(id)
      discardFailed()
      throw error
    } finally {
      pending.delete(id)
      schedule()
    }
  }

  // A spell or a marching wizard can reach a district before its artwork is needed.
  async function prepareHidden(site: Location) {
    const { id } = site
    const ready = districts.get(id) ?? hidden.get(id)
    if (ready) return ready
    const started = generation
    const [level] = await Promise.all([source(site), prepare()])
    if (started !== generation) return { site, level, ground: level }
    const field = owned.has(id) && !level.town ? undefined : await world.approach(site, level)
    const battle = { site, level, ground: field ? { ...level, ...field } : level }
    if (started === generation && background.has(site) && !districts.has(id)) hidden.set(id, battle)
    return battle
  }

  function requestBattle(site: Location) {
    const { id } = site
    const pending = preparing.get(id)
    if (pending) return pending
    const request = prepareHidden(site).finally(() => {
      if (preparing.get(id) === request) preparing.delete(id)
    })
    preparing.set(id, request)
    return request
  }

  function schedule() {
    const next = queue[0]?.id
    const loadNext = (site: Location) => {
      const level = staged.get(site.id)
      if (level && !sheets.get(level.race)) return
      if (!districts.has(site.id) && !pending.has(site.id) && !failed.has(site.id)) void load(site).catch(report)
    }
    if (pending.size < 2 && next !== undefined) {
      const target = wanted.find(site => site.id === next)
      if (target) loadNext(target)
    }
    for (const site of wanted) {
      if (pending.size >= 2) break
      loadNext(site)
    }
    for (const site of background) {
      if (pending.size + preparing.size >= 2) break
      const { id } = site
      if (districts.has(id) || hidden.has(id) || pending.has(id) || preparing.has(id) || failed.has(id)) continue
      void requestBattle(site).then(() => {
        if (watching && background.has(site)) sync()
      }, error => {
        failed.add(id)
        report(error)
      }).finally(schedule)
    }
  }

  function suspend() {
    cancel()
    watching = false
    background.clear()
    center = undefined
    captureCount = strayVersion = -1
    checkTroopsAt = 0
    wanted = []
    staged.clear()
    deferred = false
  }

  function disconnect() {
    suspend()
    active = []
    guardians = []
    occupied = undefined
    visible = 0
    inFlight.clear()
    connected = false
    workerTool = undefined
    layers.clear()
  }

  function detachRegion() {
    generation++
    preparing.clear()
    hidden.clear()
    recent.clear()
    suspend()
    sync()
    layers.clear()
  }

  async function rebuild(site: Location, level: Level, army: ReturnType<typeof armyFor>, landing?: Point) {
    const [ground] = await Promise.all([level.town && world.approach(site, level), prepare()])
    detachRegion()
    for (const id of world.affectedByTown(site.id)) districts.delete(id)
    const entry = regionEntry(site, level, ground ? { ...level, ...ground } : level, army)
    strays.equip(army.roster[0], army.abilities, army.upgrades, army.bonuses)
    send({ type: 'rebuild', entry, origin: { x: site.x, y: site.y }, sessionId: session, landing, troops: strays.nearTown(site, level) })
  }

  function updateActivity() {
    if (captureCount !== owned.size) {
      patrols = activity!.garrisons()
      captureCount = owned.size
      aroundFights = activity!.combat(fighting, reserves)
      strayVersion = -1
    }
    if (strayVersion !== strays.areaRevision && tick >= checkTroopsAt) {
      checkTroopsAt = tick + 15
      strayVersion = strays.areaRevision
      aroundTroops.clear()
      for (const { point, margin } of strays.areas()) activity!.around(point, margin + engagementRadius, aroundTroops, true)
    }
    const next = new Set([...aroundWizard, ...aroundFights, ...aroundTroops, ...patrols, ...recent.keys()])
    for (const [id, battle] of hidden) if (!next.has(battle.site)) hidden.delete(id)
    background = next
  }

  function trackWizard(point: Point) {
    if (center && Math.abs(center.x - point.x) < 64 && Math.abs(center.y - point.y) < 64) return false
    center = { ...point }
    aroundWizard.clear()
    activity!.around(point, 512, aroundWizard)
    return true
  }

  function follow(point: Point) {
    if (!watching || !trackWizard(point)) return
    updateActivity()
    sync()
    schedule()
  }

  function observe(data: GameSnapshot) {
    if (data.summonTick !== undefined) tick = data.summonTick
    if (data.fighting) fighting = data.fighting
    if (data.reserves) reserves = data.reserves
    if (!watching) return
    observeGuardians()
    if (data.fighting || data.reserves) aroundFights = activity!.combat(fighting, reserves)
    let expired = false
    for (const [site, until] of recent) {
      if (tick < until) continue
      recent.delete(site)
      expired = true
    }
    if (!expired && !data.fighting && !data.reserves && owned.size === captureCount && (strayVersion === strays.areaRevision || tick < checkTroopsAt)) return
    updateActivity()
    sync()
    schedule()
  }

  function spellSites(target: Point, end: Point | undefined, radius: number, path?: readonly Point[]) {
    const affected = new Set<Location>()
    const { left, right, top, bottom } = measurePath(path ?? (end ? [target, end] : [target]))
    const center = { x: (left + right) / 2, y: (top + bottom) / 2 }
    activity!.around(center, Math.max(right - left, bottom - top) / 2 + radius + pursuitRadius, affected)
    return affected
  }

  async function prepareCast(target: Point, end: Point | undefined, spell: Spell, path?: readonly Point[]) {
    if (!watching) return true
    const current = session, started = generation
    const { radius, split, duration } = spellStats(spell, equipped.upgrades)
    const affected = spellSites(target, end, Math.max(96, split ? radius * 2 : radius), path)
    const prepared = await Promise.all([...affected].map(requestBattle))
    if (!watching || current !== session || started !== generation) return false
    const until = tick + 60 + (path ? Math.ceil(duration * 1000 / stepMs) : 0)
    for (const battle of prepared) {
      recent.set(battle.site, Math.max(recent.get(battle.site) ?? 0, until))
      if (!districts.has(battle.site.id)) hidden.set(battle.site.id, battle)
    }
    updateActivity()
    sync(true)
    return true
  }

  function move(sites: Location[], sessionId: number, army: ReturnType<typeof armyFor>, wizard?: Point) {
    if (session !== sessionId) {
      disconnect()
      session = sessionId
      equipped = army
    }
    if (!connected && !wanted.length && sites.length) send({ type: 'stop' })
    if (sites.length !== wanted.length || sites.some((site, i) => site.id !== wanted[i].id)) {
      failed.clear()
      failedSheets.clear()
    }
    if (wizard) {
      activity ??= districtActivity(world, owned)
      watching = true
      // Local spell projections are derived, never saved inside individual districts.
      for (const effect of restoredMagic ?? []) {
        if (effect.until <= tick) continue
        for (const site of spellSites(effect, effect.end, effect.radius, effect.path)) {
          recent.set(site, Math.max(recent.get(site) ?? 0, effect.until))
        }
      }
      restoredMagic = undefined
      for (const site of wanted) if (!sites.includes(site) && districts.has(site.id)) recent.set(site, Math.max(recent.get(site) ?? 0, tick + 60))
      trackWizard(wizard)
      updateActivity()
    }
    wanted = sites
    if (staged.size || queue.length || held) {
      const ids = new Set(sites.map(site => site.id))
      for (const id of staged.keys()) if (!ids.has(id)) staged.delete(id)
      reconcileStroke(ids)
    }
    sync()
    schedule()
    // Outside every district the wizard still needs the worker clock, even without spells.
    if (watching && !connected && !starting && !wanted.length && !background.size) {
      starting = true
      void prepare().then(() => {
        if (watching && !connected) sync(true)
      }).catch(report).finally(() => { starting = false })
    }
  }

  function record(data: GameSnapshot, saved: number | undefined) {
    let id = data.checkpoint
    if (saved !== undefined && data.captures?.includes(saved) && (id === undefined || data.captures.includes(id))) {
      id = active.find(({ site }) => !owned.has(site.id) && !data.captures!.includes(site.id)
        && districtFrame(data, site.id)?.count)?.site.id
    }
    const target = id === undefined ? undefined : districts.get(id) ?? hidden.get(id)
    if (target && saved !== id && !owned.has(target.site.id) && !data.captures?.includes(target.site.id)) {
      checkpoint(target.site, target.level)
    }
    for (const captured of data.captures ?? []) capture(byId.get(captured)!)
    if (data.district !== undefined && !owned.has(data.district) && isVictory(data)) capture(byId.get(data.district)!)
  }

  function present(data: GameSnapshot) {
    if (active.length && data.summonTick !== undefined && data.summonTick >= checkIdleAt) {
      checkIdleAt = data.summonTick + 15
      const enemies = active.filter(d => !owned.has(d.site.id))
      if (enemies.length) strays.regroup(({ x, y }, margin) => enemies.some(({ site, ground }) =>
        Math.abs(site.x - x) <= ground.width / 2 + margin && Math.abs(site.y - y) <= ground.height / 2 + margin))
    }
    // Keep each previous view through the snapshot that supersedes it, including a pan out and back.
    const acknowledged = data.regionRevision
    if (acknowledged !== undefined) {
      for (const key of inFlight.keys()) if (key <= acknowledged) inFlight.delete(key)
      if (deferred) sync()
      trim()
    }
  }

  function draw(origin: Location, view: View, old: GameSnapshot | undefined, now: GameSnapshot, alpha: number, time: number, idle?: number) {
    for (const id of layers.keys()) if (!now.neighbors?.some(d => d.id === id)) layers.delete(id)
    for (const { id, frame } of now.neighbors ?? []) {
      const district = districts.get(id)
      if (!district) continue
      const { site, level, scenery } = district
      let layer = layers.get(id)
      if (!layer) layers.set(id, layer = scene.district())
      const offset = { ...view, cx: view.cx + site.x - origin.x,
        cy: view.cy + (site.y - origin.y) * projection }
      layer.overlay(id, level, offset, scenery, districtFrame(old, id) ?? frame, frame, alpha, time, idle)
    }
  }

  return { move, follow, observe, prepareCast, suspend, disconnect, detachRegion, rebuild, draw, nearest, sample, select, afterBrush, endStroke, cancelStroke, cancel, record, present, districts, byId, frame: districtFrame,
    get connected() { return connected || wanted.length > 0 } }
}
