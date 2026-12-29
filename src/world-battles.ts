import type { Kingdom, Location } from './generation/campaign.ts'
import type { createStrays } from './rendering/strays.ts'
import type { createScene } from './rendering/scene.ts'
import { loadSheet, loadUnits } from './rendering/sheets.ts'
import { resolveBattleInput } from './simulation/battle-input.ts'
import type { GameCommand, Region } from './simulation/worker-protocol.ts'
import { unitCatalogs } from './content/units.ts'
import type { armyFor } from './progression.ts'
import { isVictory, projection, pursuitRadius, type Brush, type GameSnapshot, type Level, type Point, type Tool, type View } from './world.ts'

type Scene = ReturnType<typeof createScene>
type District = { site: Location, level: Level, ground: Level, scenery: ImageBitmap }
type Options = {
  world: Kingdom
  scene: Scene
  strays: ReturnType<typeof createStrays>
  owned: ReadonlyMap<number, Location>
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

export function createBattlefield({ world, scene, strays, owned, source, prepare, send, tool, report, changed, capture, checkpoint }: Options) {
  const districts = new Map<number, District>()
  const pending = new Set<number>()
  const layers = new Map<number, ReturnType<Scene['district']>>()
  let wanted: Location[] = []
  let active: District[] = []
  let session = 0
  let equipped: ReturnType<typeof armyFor>
  let connected = false
  let checkIdleAt = 0
  let queue: { point: Brush, tool: Tool, id: number }[] = []
  const byId = new Map(world.plan.sites.map(s => [s.id, s]))

  function cancel() {
    queue = []
  }

  function endStroke() {
    // A stroke entering open country may still be waiting for its last district.
    const last = queue.at(-1)
    if (last && last.point.type !== 'up') queue.push({ ...last, point: { ...last.point, type: 'up' } })
    send({ type: 'stop' })
  }

  function flush() {
    while (queue.length) {
      const sample = queue[0]
      if (!wanted.some(s => s.id === sample.id)) {
        cancel()
        send({ type: 'stop' })
        break
      }
      if (!districts.has(sample.id)) return
      send({ type: 'select', tool: sample.tool })
      send(sample.point)
      queue.shift()
    }
    const selected = tool()
    if (selected !== undefined) send({ type: 'select', tool: selected })
  }

  function nearest(point: Point) {
    let best = Infinity, result: Location | undefined
    for (const site of wanted) {
      if (owned.has(site.id)) continue
      const x = point.x - site.x, y = point.y - site.y
      const level = districts.get(site.id)?.level
      if (Math.abs(x) > (level ? level.width / 2 : 640) + pursuitRadius ||
        Math.abs(y) > (level ? level.height / 2 : 640) + pursuitRadius) continue
      const distance = x * x + y * y
      if (distance < best) {
        best = distance
        result = site
      }
    }
    return result
  }

  function sample(point: Brush) {
    const destination = nearest(point)
    const selected = tool()
    if (!destination || selected === undefined || selected === 'eraser') {
      if (connected) send(point)
      return
    }
    if (!queue.length && districts.has(destination.id)) return send(point)
    if (!queue.length) send({ type: 'stop' })
    queue.push({ point: queue.length ? point : { ...point, type: 'down' }, tool: selected, id: destination.id })
  }

  function sync() {
    const ready = wanted.flatMap(site => districts.get(site.id) ?? [])
    if (ready.length === active.length && ready.every((d, i) => d === active[i])) return
    const add: Region['add'] = []
    for (const { site, level, ground } of ready) {
      if (active.some(d => d.site.id === site.id)) continue
      const input = resolveBattleInput({ ...level, ...equipped }, unitCatalogs[equipped.playerRace], equipped.roster)
      const { width, height, terrain } = ground
      add.push({ id: site.id, captured: owned.has(site.id), level: { ...input, roaming: true },
        field: ground !== level ? { width, height, terrain } : undefined })
    }
    active = ready
    const sites = ready.map(({ site: { id, x, y } }) => ({ id, x, y }))
    if (add.length) checkIdleAt = 0
    send({ type: 'region', sites, add, sessionId: session })
    connected = true
    changed()
    flush()
  }

  async function load(site: Location) {
    const { id } = site
    pending.add(id)
    try {
      const [level] = await Promise.all([source(site), prepare()])
      if (!wanted.includes(site)) return
      const [scenery, units, field] = await Promise.all([loadSheet(level.race), loadUnits(level.race, false),
        owned.has(id) ? undefined : world.approach(site, level)])
      while (wanted.includes(site)) {
        await new Promise(requestAnimationFrame)
        if (!wanted.includes(site)) return
        if (!scene.prepareSheet(scenery) || !scene.prepareUnits(units)) continue
        scene.setUnits(units)
        districts.set(id, { site, level, ground: field ? { ...level, ...field } : level, scenery })
        sync()
        break
      }
    } finally {
      pending.delete(id)
    }
  }

  function suspend() {
    cancel()
    // Drop outstanding loads but retain the districts needed by in-flight snapshots.
    wanted = active.map(d => d.site)
  }

  function disconnect() {
    cancel()
    wanted = []
    active = []
    connected = false
    layers.clear()
  }

  function move(sites: Location[], sessionId: number, army: ReturnType<typeof armyFor>) {
    if (session !== sessionId) {
      disconnect()
      session = sessionId
      equipped = army
    }
    wanted = sites
    sync()
    for (const site of sites) {
      if (!districts.has(site.id) && !pending.has(site.id)) void load(site).catch(report)
    }
  }

  function record(data: GameSnapshot, saved: number | undefined) {
    let id = data.checkpoint
    if (saved !== undefined && data.captures?.includes(saved) && (id === undefined || data.captures.includes(id))) {
      id = active.find(({ site }) => !owned.has(site.id) && !data.captures!.includes(site.id)
        && districtFrame(data, site.id)?.count)?.site.id
    }
    const target = id === undefined ? undefined : districts.get(id)
    if (target && saved !== id && !owned.has(target.site.id) && !data.captures?.includes(target.site.id)) {
      checkpoint(target.site, target.level)
    }
    for (const captured of data.captures ?? []) capture(byId.get(captured)!)
    if (data.district !== undefined && !owned.has(data.district) && isVictory(data)) capture(byId.get(data.district)!)
  }

  function present(data: GameSnapshot) {
    if (data.district !== undefined && data.summonTick !== undefined && data.summonTick >= checkIdleAt) {
      checkIdleAt = data.summonTick + 15
      const enemies = active.filter(d => !owned.has(d.site.id))
      if (enemies.length) strays.regroup(({ x, y }, margin) => enemies.some(({ site, ground }) =>
        Math.abs(site.x - x) <= ground.width / 2 + margin && Math.abs(site.y - y) <= ground.height / 2 + margin))
    }
    // A snapshot can still be in flight after a pan. Evict only after the worker has caught up.
    if (districts.size > 16 && data.district === active[0]?.site.id &&
      data.neighbors?.length === active.length - 1 && active.every(d => districtFrame(data, d.site.id))) {
      for (const [id, district] of districts) if (!wanted.includes(district.site)) districts.delete(id)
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

  return { move, suspend, disconnect, draw, nearest, sample, endStroke, cancel, record, present, districts, frame: districtFrame,
    get connected() { return connected || wanted.length > 0 } }
}
