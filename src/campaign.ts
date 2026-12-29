import { bindKingdomDialog } from './kingdom-dialog.ts'
import type { KingdomStats } from './kingdom-stats.ts'
import { biomeFor } from './content/biomes.ts'
import type { GameCommand } from './simulation/worker-protocol.ts'
import type { PlayerColor } from './content/player-color.ts'
import { races } from './content/races.ts'
import type { Kingdom, Location } from './generation/campaign.ts'
import { worldHeight, worldWidth } from './generation/world-grid.ts'
import { atDrawingScale, atlasWindow, battleView, battleWindow, districtView, bindAtlas, fitAtlas, focusScale, inBattleReach, inspectionAt, maxAtlasZoom, openingLimits, zoomOutProgress, type AtlasView, type CameraControls, type CameraLimits } from './input/atlas.ts'
import { groundCenter } from './rendering/landscape-layout.ts'
import { landscape, type DistrictArt } from './rendering/atlas.ts'
import { marker } from './rendering/atlas-settlements.ts'
import { campaignRoutes } from './rendering/campaign.ts'
import type { DefenseState } from './rendering/defenses.ts'
import { settlementArt } from './rendering/settlement-art.ts'
import { grassColor } from './rendering/sketch.ts'
import { projection, type GameSnapshot, type Level, type Point, type View } from './world.ts'
import { nearEnemy } from './onboarding.ts'
import { createStrays } from './rendering/strays.ts'
import { inspectScene, type FrozenSnapshot } from './rendering/inspection.ts'
import type { createScene } from './rendering/scene.ts'
import { inspectLayers } from './input/inspect-field.ts'
import { createBattlefield } from './world-battles.ts'
import { bindDebug, type DebugActions } from './debug.ts'
import './campaign.css'

const campaign = document.querySelector<HTMLElement>('#campaign')!
campaign.innerHTML = `
  <div id="atlas" hidden aria-label="Use WASD, arrow keys, a middle mouse drag or two fingers to pan. Scroll or pinch to zoom. Home returns to the starting location or latest capture.">
    <div id="plane">
      <div id="lands" aria-hidden="true"></div>
      <svg id="roads" aria-hidden="true" fill="none"></svg>
      <div id="battle-layer"></div>
      <div id="settlements"></div>
    </div>
  </div>
  <div id="upgrade-notice" class="panel" role="status" hidden>
    Buy an upgrade before drawing soldiers near enemy settlements.
  </div>
  <div id="scout" class="panel" hidden></div>
  <div class="map-tools" hidden>
    <button id="home" class="panel" aria-label="Return home">
      <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M9 0h2v3h6v6h3v2h-3v6h-6v3H9v-3H3v-6H0V9h3V3h6zM5 5v10h10V5zM8 8h4v4H8z"/></svg>
    </button>
    <button id="farther" class="panel" aria-label="Zoom out">−</button>
    <button id="closer" class="panel" aria-label="Zoom in">+</button>
  </div>
`
const surface = campaign.querySelector<HTMLElement>('#atlas')!
const plane = campaign.querySelector<HTMLElement>('#plane')!
const terrain = campaign.querySelector('#lands')!
const roads = campaign.querySelector('#roads')!
const settlements = campaign.querySelector<HTMLElement>('#settlements')!
const summary = campaign.querySelector<HTMLElement>('#scout')!
const tools = campaign.querySelector<HTMLElement>('.map-tools')!
const home = campaign.querySelector<HTMLButtonElement>('#home')!

const field = campaign.querySelector<HTMLElement>('#battle-layer')!
const ground = document.querySelector<HTMLCanvasElement>('#ground')!
const actors = document.querySelector<HTMLCanvasElement>('#actors')!

export type WorldMap = ReturnType<typeof bindCampaign>
export type InspectionRenderer = ReturnType<typeof inspectScene>

export function bindCampaign(capital: Location, owned: ReadonlyMap<number, Location>, color: PlayerColor, getLevel: () => Level,
  move: (near: Location | undefined, playing: boolean, sites: Location[]) => void,
  stop: () => void, report: (error: Error) => void, onInput: (action: 'zoom' | 'pan') => void, send: (cmd: GameCommand) => void,
  stats: KingdomStats, pause: () => void, freeze: () => () => void) {
  let world: Kingdom | undefined
  const tiles = landscape(terrain, capital.seed, detail)
  const notice = campaign.querySelector<HTMLElement>('#upgrade-notice')!
  let attack = true
  let hideNotice = 0
  const strays = createStrays(report, point => {
    if (attack || !world || !nearEnemy(point, world.plan.sites, owned)) return false
    if (notice.hidden) {
      notice.hidden = false
      hideNotice = window.setTimeout(() => { notice.hidden = true }, 3200)
    }
    return true
  }, send, name => {
    stats.summon(name)
    updateKingdom()
  })
  const updateKingdom = bindKingdomDialog(stats, () => owned.size,
    () => strays.troops.reduce((n, troop) => n + Number(troop.erased === undefined), 0), pause)
  home.setAttribute('aria-keyshortcuts', 'Home')
  const frame = () => ({ left: -innerWidth / 2, right: innerWidth / 2, top: -innerHeight / 2, bottom: innerHeight / 2 })
  const bounds = {
    left: -worldWidth / 2, right: worldWidth / 2,
    top: -worldHeight * projection / 2, bottom: worldHeight * projection / 2,
  }
  const overview = () => fitAtlas(bounds, frame(), .03)
  const buttons = new Map<number, HTMLButtonElement>()
  const buildings = new Map<number, ReturnType<typeof settlementArt>>()
  const defenses = new Map<number, DefenseState>()
  let detailed = false
  let renderer: InspectionRenderer | undefined
  let thaw: (() => void) | undefined
  let visible = new Set<number>()
  let active: Location | undefined
  const live = new Set<number>()
  let view = overview()
  let targets = new Set<number>()
  let refine: number | undefined
  let requestedAt = -Infinity
  let painting: Promise<void> | undefined
  let last: Location = capital
  surface.style.setProperty('--player-color', color)
  function spot(site: Location) {
    const taken = owned.has(site.id)
    const open = targets.has(site.id)
    const button = document.createElement('button')
    button.className = 'location ' + (taken ? 'captured' : open ? 'reachable' : 'remote')
    button.style.left = site.x + 'px'
    button.style.top = site.y * projection + 'px'
    button.dataset.site = String(site.id)
    button.dataset.difficulty = String(site.difficulty)
    const state = taken ? 'In your kingdom' : 'Zoom in to draw troops'
    const detail = site.name + ' · ' + (site.id === capital.id ? 'Clearing' : site.kind) + ' · Difficulty ' + site.difficulty + ' · ' + races[site.race].name + ' · ' + biomeFor(site.biome).name
    button.ariaLabel = detail + ' · ' + state

    const label = document.createElement('span')
    label.innerHTML = `<strong>${site.difficulty}</strong><span>${site.name}</span>`
    button.append(marker(site, taken ? color : undefined), label)
    button.onpointerenter = e => {
      if (e.buttons || e.pointerType !== 'mouse') return
      summary.textContent = detail + ' · ' + state
      summary.hidden = false
    }
    button.onpointerleave = () => { summary.hidden = true }
    button.onclick = () => {
      summary.hidden = true
      camera.fly(focus(site))
    }
    return button
  }

  function paint() {
    if (campaign.hidden) return
    requestedAt = performance.now()
    const request = tiles.request(view, innerWidth, innerHeight)
    if (painting === request) return
    painting = request
    void request.catch(report)
  }

  function remember(id: number, frame: GameSnapshot) {
    if ((!frame.keepGate && !frame.cityWall) || owned.has(id)) return
    // Revisions track openings. Hits also cover partial damage between revisions.
    if (!frame.wallRevision && !frame.hits) {
      defenses.delete(id)
      return
    }
    const { sessionId, hp, wallHp, keepGate, cityWall } = frame
    defenses.set(id, { sessionId, hp, wallHp, keepGate, cityWall })
  }

  function inspectionDistrict({ x, y, width, height }: DistrictArt['layout']) {
    const { cx, cy } = groundCenter({ width, height })
    return Math.abs(x - view.x) <= cx + innerWidth / (2 * view.zoom) &&
      Math.abs(Math.round(y * projection) - view.y) <= cy + innerHeight / (2 * view.zoom)
  }

  function detail({ layout, sheet }: DistrictArt) {
    const { id } = layout
    if (campaign.hidden || live.has(id) || (!layout.buildings.length && !layout.towers.length)) return
    if (thaw ? !inspectionDistrict(layout) : !detailed || !visible.has(id)) return
    let art = buildings.get(id)
    if (!art) {
      art = settlementArt(layout, sheet, owned.has(id) ? 'captured' : defenses.get(id))
      buildings.set(id, art)
      field.before(art.canvas)
    }
    art.draw(tiles.depth)
    if (thaw) renderer?.revalidateGround()
  }

  function removeArt(id: number) {
    buildings.get(id)?.canvas.remove()
    buildings.delete(id)
  }

  function syncBuildings() {
    for (const id of buildings.keys()) {
      if (!detailed || !visible.has(id) || live.has(id)) removeArt(id)
    }
    if (!detailed) return
    for (const id of visible) {
      if (live.has(id) || buildings.has(id)) continue
      const district = tiles.districts.get(id)
      if (district) detail(district)
    }
  }

  function inspectDistricts() {
    for (const id of buildings.keys()) {
      const district = tiles.districts.get(id)
      if (district && !live.has(id) && inspectionDistrict(district.layout)) continue
      removeArt(id)
    }
    for (const [id, district] of tiles.districts) {
      if (!buildings.has(id)) detail(district)
    }
  }

  function staticCoverage(point: Point) {
    for (const art of buildings.values()) if (art.covers(point)) return true
    return false
  }

  let origin = { x: 0, y: 0 }
  let inReach = false
  let outer: { site: Location, frame: View, district: Pick<View, 'cx' | 'cy'> } | undefined
  let sampled: typeof tiles.depth | undefined
  let columns: ReturnType<typeof tiles.approachDepth> = []
  function projectBattle(site: Location, frame: View, district: Pick<View, 'cx' | 'cy'>) {
    if (!active) live.add(site.id)
    active = site
    removeArt(site.id)
    origin = { x: site.x - frame.cx, y: Math.round(site.y * projection) - frame.cy }
    field.style.left = origin.x + 'px'
    field.style.top = origin.y + 'px'
    field.style.width = frame.w + 'px'
    field.style.height = frame.h + 'px'
    const extended = frame.cx !== district.cx || frame.cy !== district.cy || frame.w !== 2 * district.cx || frame.h !== 2 * district.cy
    outer = extended ? { site, frame, district } : undefined
    sampled = undefined
    field.classList.toggle('extended', extended)
    ground.style.maskSize = 2 * district.cx + 'px ' + 2 * district.cy + 'px'
    ground.style.maskPosition = frame.cx - district.cx + 'px ' + (frame.cy - district.cy) + 'px'
  }

  function projectInspection({ x, y, zoom }: AtlasView) {
    // Keep fractional motion in a small transform even at the edges of the world.
    const west = Math.floor(x), north = Math.floor(y)
    plane.style.setProperty('--west', west + 'px')
    plane.style.setProperty('--north', north + 'px')
    plane.style.transform = `scale(${zoom}) translate(${west - x}px,${north - y}px)`
  }

  function draw(next: AtlasView) {
    if (campaign.hidden) return
    view = next
    const { x, y, zoom } = view
    if (renderer && inspectionAt(zoom, !!thaw)) {
      const entering = !thaw
      if (entering) {
        clearTimeout(refine)
        tiles.pause()
        renderer.enter()
        camera.setInspection(true)
        campaign.classList.add('inspecting')
        const resumeCountry = strays.freeze(performance.now())
        const resumeBattle = freeze()
        thaw = () => {
          resumeBattle()
          resumeCountry(performance.now())
        }
      }
      paint()
      inspectDistricts()
      if (entering) {
        tiles.resume()
        renderer.frame(performance.now())
      }
      return
    }
    const leaving = !!thaw
    if (thaw) {
      tiles.pause()
      camera.setInspection(false)
      renderer!.leave()
      plane.style.removeProperty('--west')
      plane.style.removeProperty('--north')
      thaw()
      thaw = undefined
      campaign.classList.remove('inspecting')
    }
    plane.style.transform = 'scale(' + zoom + ') translate(' + -x + 'px,' + -y + 'px)'
    plane.style.setProperty('--pin', String(Math.max(.28, Math.min(1, zoom * 15)) / zoom))
    plane.classList.toggle('overview', zoom < .16)
    plane.classList.toggle('regional', zoom < .075)
    const previous = detailed
    detailed = atDrawingScale(zoom)
    if ((previous || leaving) && !detailed) renderer?.release()
    campaign.classList.toggle('drawing', detailed)
    field.hidden = !detailed
    strays.move(detailed)
    summary.hidden = true
    roads.toggleAttribute('hidden', detailed)
    const viewport = atlasWindow(view, frame())
    const { left, top, right, bottom } = viewport
    const pad = 24 / zoom
    visible = new Set()
    let selected: Location | undefined
    const sites: Location[] = []
    let nearest = Infinity
    let territoryInFocus = false
    for (const site of world?.plan.sites ?? [last]) {
      const row = site.y * projection
      if (detailed) {
        const crop = world ? world.bounds(site) : getLevel()
        const d = (x - site.x) ** 2 + ((y - row) / projection) ** 2
        const inRange = inBattleReach(site, viewport, crop)
        if (inRange) sites.push(site)
        if (d < nearest && inRange) {
          nearest = d
          selected = site
        }
        const { cx, cy } = groundCenter(crop)
        if (site.x < left - cx || site.x > right + cx || Math.round(row) < top - cy || Math.round(row) > bottom + cy) continue
      } else if (site.x < left - pad || site.x > right + pad || row < top - pad || row > bottom + pad) continue
      if (zoom < .035 && !owned.has(site.id) && !targets.has(site.id) && site.id !== last.id) continue
      if ((owned.size ? owned.has(site.id) : site.id === capital.id) &&
        Math.abs(site.x - x) * zoom <= innerWidth * .4 && Math.abs(row - y) * zoom <= innerHeight * .4) territoryInFocus = true
      visible.add(site.id)
      if (!detailed && !buttons.has(site.id)) {
        const pin = spot(site)
        buttons.set(site.id, pin)
        settlements.append(pin)
      }
    }
    for (const [id, pin] of buttons) {
      if (!detailed && visible.has(id)) continue
      pin.remove()
      buttons.delete(id)
    }
    syncBuildings()
    home.classList.toggle('kingdom-away', !detailed || !territoryInFocus)
    inReach = !!selected
    if (selected) {
      const distance = (s: Location) => (x - s.x) ** 2 + (y / projection - s.y) ** 2
      sites.sort((a, b) => Number(b === selected) - Number(a === selected)
        || Number(visible.has(b.id)) - Number(visible.has(a.id)) || distance(a) - distance(b))
    }
    move(selected, detailed, sites)
    clearTimeout(refine)
    if (leaving || previous !== detailed || !painting || performance.now() - requestedAt >= 120) paint()
    else refine = window.setTimeout(paint, 64)
    if (leaving) tiles.resume()
  }

  function focus(site: Location) {
    return { x: site.x, y: site.y * projection, zoom: focusScale(innerWidth, innerHeight) }
  }
  let confined = false
  const normalMax = () => Math.min(32, Math.max(10, innerWidth / 200))
  function limits(): CameraLimits {
    const max = renderer ? maxAtlasZoom : normalMax()
    return confined ? openingLimits(last, getLevel(), innerWidth, innerHeight, max) : { min: overview().zoom, max, bounds }
  }
  const camera = bindAtlas(surface, draw, () => camera.fly(limits().start ?? focus(last)), stop, limits, onInput)
  function refresh() {
    // Capture and lesson callbacks may run synchronously inside the exit draw.
    if (!thaw) draw(view)
  }
  function territory(site: Location) {
    last = site
    targets = new Set(world ? [...world.frontier(owned)].map(s => s.id) : [capital.id])
    settlements.replaceChildren()
    buttons.clear()
    home.title = home.ariaLabel = 'Return to ' + site.name
    if (world) campaignRoutes(roads, world.plan, owned, color)
    refresh()
  }

  return {
    camera: camera.inspectionCamera,
    inspect: (scene: ReturnType<typeof createScene>, snapshot: FrozenSnapshot) =>
      inspectScene(scene, camera.inspectionCamera, surface, () => origin, tiles, projectInspection, snapshot, staticCoverage),
    invalidateFrozen() { renderer?.invalidateFrozen() },
    skipBattle() { renderer?.skipBattle() },
    enableInspection(next: InspectionRenderer) { renderer = next },
    get inspection() { return thaw ? renderer : undefined },
    jump: (site: Location) => camera.jump(focus(site)),
    bindDebug(actions: DebugActions) {
      return bindDebug({
        ...actions, worldSeed: capital.seed, sites: () => world?.plan.sites,
        inspecting: () => !!thaw || !!renderer && inspectionAt(camera.inspectionCamera.view.zoom, false),
        center: () => ({ x: view.x, y: view.y / projection }),
      })
    },
    updateKingdom, strays, projectBattle, createBattlefield, inspectLayers,
    battleWindow: (site: Location) => battleWindow(districtView(site, view, innerWidth, innerHeight)),
    rememberDefenses(id: number, snapshot: GameSnapshot) {
      remember(id, snapshot)
      for (const other of snapshot.neighbors ?? []) remember(other.id, other.frame)
    },
    showBattles(id: number, neighbors: readonly { id: number }[] | undefined) {
      if (live.size === 1 + (neighbors?.length ?? 0) && live.has(id) && neighbors?.every(d => live.has(d.id))) return
      live.clear()
      live.add(id)
      for (const other of neighbors ?? []) live.add(other.id)
      if (thaw) inspectDistricts()
      else syncBuildings()
    },
    setControls(next: CameraControls & { attack: boolean }) {
      const changed = attack !== next.attack || confined !== next.confined
      attack = next.attack
      if (attack) {
        clearTimeout(hideNotice)
        notice.hidden = true
      }
      confined = next.confined
      camera.setControls(next)
      settlements.inert = confined || !next.pan || !next.zoom
      if (changed) refresh()
      if (!next.zoom && active && !detailed) camera.jump(focus(active))
    },
    get zoomProgress() { return zoomOutProgress(view.zoom, { ...limits(), max: normalMax() }) },
    get visible() { return !field.hidden && !!active && (visible.has(active.id) || !!outer && inReach || strays.troops.length > 0) },
    get approachColumns() {
      if (!outer) return
      if (sampled !== tiles.depth) {
        const { site, frame, district } = outer
        columns = tiles.approachDepth(site.x, Math.round(site.y * projection), frame, district)
        sampled = tiles.depth
      }
      return columns
    },
    relative: (site: Location) => districtView(site, view, innerWidth, innerHeight),
    refresh,
    connect(kingdom: Kingdom) {
      world = kingdom
      tiles.connect(world.connectPainter)
      strays.connect(world)
      territory(last)
    },
    capture(site: Location) {
      defenses.delete(site.id)
      removeArt(site.id)
      territory(site)
    },
    show(site: Location, initial: View, district: View, wheels: WheelEvent[]) {
      territory(site)
      surface.hidden = tools.hidden = false
      campaign.style.backgroundColor = grassColor(site.biome)
      field.append(ground, actors)
      surface.append(document.querySelector('#game')!)
      projectBattle(site, district, district)
      view = battleView(site, initial, innerWidth)
      campaign.hidden = false
      camera.jump(view)
      draw(view)
      for (const wheel of wheels) camera.wheel(wheel)
    },
  }
}
