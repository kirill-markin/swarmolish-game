import type { Scar } from './generation/scars.ts'
import { restoreCamera, saveCamera } from './input/camera-save.ts'
import { bindWizard, type WizardControls } from './input/wizard.ts'
import { bindPause } from './input/pause.ts'
import { paintWizardRange, paintWizardTarget } from './rendering/wizard-range.ts'
import { bindKingdomDialog } from './kingdom-dialog.ts'
import type { KingdomStats } from './kingdom-stats.ts'
import { biomeFor } from './content/biomes.ts'
import type { GameCommand } from './simulation/worker-protocol.ts'
import type { PlayerColor } from './content/player-color.ts'
import { races } from './content/races.ts'
import type { Kingdom, Location } from './generation/campaign.ts'
import type { WorldLayout } from './generation/campaign-base.ts'
import { districtBounds, settlement } from './generation/settlement-size.ts'
import { segmentIndex, worldGrid } from './generation/world-grid.ts'
import { atDrawingScale, atlasWindow, battleResumeView, battleView, battleWindow, districtView, bindAtlas, capitalView, constrainView, defeatView, fitAtlas, focusScale, homeView, inBattleReach, maxAtlasZoom, openingLimits, wizardLessonView, zoomOutProgress, type AtlasBounds, type AtlasView, type CameraAction, type CameraControls, type CameraLimits } from './input/atlas.ts'
import { battleDensity } from './rendering/atlas-tiles.ts'
import { groundCenter } from './rendering/landscape-layout.ts'
import { landscape, type DistrictArt } from './rendering/atlas.ts'
import { marker, warmMarkers } from './rendering/atlas-settlements.ts'
import type { Calm } from './warm-up.ts'
import { pendingTerritoryBounds } from './rendering/territory.ts'
import { settlementArt, settlementPreviews } from './rendering/settlement-art.ts'
import { grassColor } from './rendering/sketch.ts'
import { projection, type Level, type Point, type View } from './world.ts'
import { wizardTargetRadius } from './wizard.ts'
import { nearEnemy, westernVillageId, type Lesson } from './onboarding.ts'
import { createStrays } from './rendering/strays.ts'
import { inspectLayers } from './input/inspect-field.ts'
import { bindLessonArrow } from './input/lesson-arrow.ts'
import { createBattlefield } from './world-battles.ts'
import { bindDebug, type DebugActions } from './debug.ts'
import './campaign.css'
import './input/spell-aim.css'

const campaign = document.querySelector<HTMLElement>('#campaign')!
campaign.innerHTML = `
  <div id="atlas" hidden aria-label="Use WASD, arrow keys or a middle mouse drag to pan. On a touchscreen or trackpad, slide two fingers to pan. Pinch or use the mouse wheel to zoom. Home shows all captured settlements or the capital before your first capture.">
    <div id="plane">
      <div id="lands" aria-hidden="true"></div>
      <svg id="territory" aria-hidden="true">
        <path id="perimeter"/>
        <use href="#perimeter"/>
      </svg>
      <canvas id="wizard-range" aria-hidden="true"></canvas>
      <canvas id="wizard-target" aria-hidden="true" hidden></canvas>
      <div id="battle-layer"></div>
      <div id="settlements"></div>
    </div>
  </div>
  <div id="upgrade-notice" class="panel" role="status" hidden>
    Buy Fireball before drawing soldiers near enemy settlements.
  </div>
  <div id="scout" class="panel" hidden></div>
  <div class="map-tools" hidden>
    <button id="home" class="panel" aria-label="Return home">
      <svg class="home-icon" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M9 0h2v3h6v6h3v2h-3v6h-6v3H9v-3H3v-6H0V9h3V3h6zM5 5v10h10V5zM8 8h4v4H8z"/></svg>
    </button>
    <button id="farther" class="panel" aria-label="Zoom out">−</button>
    <button id="closer" class="panel" aria-label="Zoom in">+</button>
  </div>
`
const surface = campaign.querySelector<HTMLElement>('#atlas')!
const plane = campaign.querySelector<HTMLElement>('#plane')!
const terrain = campaign.querySelector('#lands')!
const perimeter = campaign.querySelector('#perimeter')!
const settlements = campaign.querySelector<HTMLElement>('#settlements')!
const summary = campaign.querySelector<HTMLElement>('#scout')!
const tools = campaign.querySelector<HTMLElement>('.map-tools')!
const home = campaign.querySelector<HTMLButtonElement>('#home')!

const labelZoom = .075
const markerZoom = { farm: .045, village: .035, town: .025, city: 0, citadel: 0, metropolis: 0 }

function markerThresholds(world: Kingdom) {
  const metropolisGap = 68
  const landmarks = world.plan.sites.filter(site => !markerZoom[site.footprint.scale] && !world.scarred(site))
  const nearby = segmentIndex(landmarks.map(({ x, y, footprint: { scale } }) => {
    const point = { x, y: y * projection }
    const gap = scale === 'metropolis' ? metropolisGap : scale === 'citadel' ? 56 : 46
    return { a: point, b: point, gap, radius: gap / markerZoom.town }
  }), 0, metropolisGap / markerZoom.town)
  const thresholds = new Map<number, number>()
  for (const site of world.plan.sites) {
    const start = markerZoom[site.footprint.scale]
    if (!start) continue
    // Stagger each tier by seed so panning never changes which neighbors appear.
    let zoom = start + .01 * site.seed / 2 ** 32
    const y = site.y * projection
    for (const { a, gap } of nearby(site.x, y)) {
      zoom = Math.max(zoom, gap / Math.hypot(a.x - site.x, a.y - y))
    }
    thresholds.set(site.id, Math.min(zoom, labelZoom))
  }
  return thresholds
}

const field = campaign.querySelector<HTMLElement>('#battle-layer')!
const ground = document.querySelector<HTMLCanvasElement>('#ground')!
const actors = document.querySelector<HTMLCanvasElement>('#actors')!

export { battleAutosave } from './battle-autosave.ts'

export type WorldMap = ReturnType<typeof bindCampaign>

export function bindCampaign(capital: Location, layout: WorldLayout, owned: ReadonlyMap<number, Location>, color: PlayerColor, getLevel: () => Level,
  move: (near: Location | undefined, playing: boolean, sites: Location[]) => void,
  stop: () => void, report: (error: Error) => void, onInput: (action: CameraAction) => void, send: (cmd: GameCommand) => void,
  stats: KingdomStats, pause: () => void, togglePause: () => void, wizardOptions: WizardControls) {
  const range = campaign.querySelector<HTMLCanvasElement>('#wizard-range')!
  const brush = range.getContext('2d')!
  const targetCanvas = campaign.querySelector<HTMLCanvasElement>('#wizard-target')!
  const wizard = bindWizard(surface, wizardOptions, stop, report, drawRange)
  const showPause = bindPause(togglePause)
  let world: Kingdom | undefined
  const grid = worldGrid(capital.seed, layout)
  const tiles = landscape(terrain, capital.seed, layout, detail)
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
  }, grid)
  strays.setWizard(wizard.point)
  document.querySelector('#demo')!.append(home.querySelector('svg')!.cloneNode(true))
  bindLessonArrow()
  const updateKingdom = bindKingdomDialog(stats, () => owned.size,
    () => strays.troops.reduce((n, troop) => n + Number(troop.erased === undefined), 0), pause)
  home.setAttribute('aria-keyshortcuts', 'Home')
  const frame = () => ({ left: -innerWidth / 2, right: innerWidth / 2, top: -innerHeight / 2, bottom: innerHeight / 2 })
  const bounds = {
    left: grid.left, right: grid.right,
    top: grid.top * projection, bottom: grid.bottom * projection,
  }
  const overview = () => fitAtlas(bounds, frame(), .03)
  const buttons = new Map<number, ReturnType<typeof spot>>()
  let thresholds = new Map<number, number>()
  const buildings = new Map<number, ReturnType<typeof settlementArt>>()
  let previewsChanged = false
  const previews = settlementPreviews(owned.keys(), id => {
    // A district can rejoin and leave again between two paints.
    if (buildings.has(id)) {
      removeArt(id)
      previewsChanged = true
    }
  })
  let detailed = false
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
  function spot(site: Location, scale: keyof typeof markerZoom) {
    const taken = owned.has(site.id)
    const open = targets.has(site.id)
    const button = document.createElement('button')
    button.className = 'location ' + (taken ? 'captured' : open ? 'reachable' : 'remote')
    button.style.left = site.x + 'px'
    button.style.top = site.y * projection + 'px'
    button.dataset.site = String(site.id)
    button.dataset.scale = scale
    const state = taken ? 'In your kingdom' : 'Zoom in to draw troops'
    const title = site.name + ' · ' + (site.id === capital.id ? 'Clearing' : site.kind)
    const info = ' · ' + races[site.race].name + ' · ' + biomeFor(site.biome).name + ' · ' + state
    const label = document.createElement('span')
    label.innerHTML = `<strong>…</strong><span>${site.name}</span>`
    button.append(marker(site, taken ? color : undefined), label)
    button.ariaLabel = title + info
    function showRating(value: number) {
      button.dataset.difficulty = String(value)
      button.ariaLabel = title + ' · Difficulty ' + value + info
      label.firstElementChild!.textContent = String(value)
      if (button.isConnected && button.classList.contains('hovered')) summary.textContent = button.ariaLabel
    }
    let requested = false
    function rate() {
      if (requested || !world) return
      requested = true
      if (site.difficulty) showRating(site.difficulty)
      else void world.rate(site).then(showRating).catch(report)
    }
    button.onfocus = rate
    button.onpointerenter = e => {
      if (e.buttons || e.pointerType !== 'mouse') return
      rate()
      button.classList.add('hovered')
      summary.textContent = button.ariaLabel
      summary.hidden = false
    }
    button.onpointerleave = e => {
      if (e.pointerType !== 'mouse') return
      button.classList.remove('hovered')
      summary.hidden = true
    }
    button.onclick = () => {
      summary.hidden = true
      camera.fly(focus(site))
    }
    return { button, rate }
  }

  function paint(requestTiles: typeof tiles.request) {
    if (campaign.hidden) return
    requestedAt = performance.now()
    const request = requestTiles(view, innerWidth, innerHeight)
    if (painting === request) return
    painting = request
    void request.catch(report)
  }

  function detail({ layout, sheet }: DistrictArt) {
    const { id } = layout
    if (campaign.hidden || live.has(id) || (!layout.buildings.length && !layout.towers.length)) return
    if (!detailed || !visible.has(id)) return
    let art = buildings.get(id)
    if (!art) {
      art = settlementArt(layout, sheet, previews.get(id))
      buildings.set(id, art)
      field.before(art.canvas)
    }
    if (tiles.density <= 1) return art.draw(tiles.depth)
    const crop = battleWindow(districtView(layout, view, innerWidth, innerHeight))
    art.draw(tiles.depth, { view: crop, density: battleDensity(crop, tiles.density) })
  }

  function removeArt(id: number) {
    buildings.get(id)?.remove()
    buildings.delete(id)
  }

  function syncBuildings() {
    for (const id of buildings.keys()) {
      if (!detailed || !visible.has(id) || live.has(id)) removeArt(id)
    }
    if (!detailed) return
    for (const id of visible) {
      if (live.has(id) || (buildings.has(id) && tiles.density <= 1)) continue
      const district = tiles.districts.get(id)
      if (district) detail(district)
    }
  }

  let inReach = false
  let openingGround = true
  let extended = false
  let projected: { site: Location, frame: View } | undefined
  let sampled: typeof tiles.depth | undefined
  let columns: ReturnType<typeof tiles.approachDepth>
  function atlasTerrain() {
    return !openingGround || tiles.terrainReady
  }
  let ring: { point: Point, reach: number, target: Point | undefined, view: AtlasView, depth?: typeof tiles.depth, opening?: typeof projected } | undefined
  function drawRange(point: Point, target: Point | undefined) {
    const opening = detailed && !atlasTerrain() ? projected : undefined
    const depth = detailed && !opening ? tiles.depth : undefined
    const reach = strays.range
    if (ring?.point === point && ring.reach === reach && ring.target === target && ring.view === view && ring.depth === depth && ring.opening === opening
      && range.width === innerWidth && range.height === innerHeight) return
    if (range.width !== innerWidth) range.width = innerWidth
    if (range.height !== innerHeight) range.height = innerHeight
    // Before the atlas is ready, the opening field has its own ground below WebGL trees.
    if (opening && range.parentElement !== field) ground.after(range, targetCanvas)
    if (!opening && range.parentElement !== plane) terrain.after(range, targetCanvas)
    const x = opening ? opening.site.x - opening.frame.cx : 0
    const y = opening ? Math.round(opening.site.y * projection) - opening.frame.cy : 0
    range.style.transform = `translate(${view.x - x}px, ${view.y - y}px) scale(${1 / view.zoom}) translate(-50%, -50%)`
    paintWizardRange(brush, point, view, depth, reach)
    if (ring?.target !== target) {
      targetCanvas.hidden = !target
      if (!target) targetCanvas.width = targetCanvas.height = 0
    }
    if (target && (ring?.target !== target || ring.view.zoom !== view.zoom || ring.depth !== depth || ring.opening !== opening)) {
      const row = target.y * projection
      const radius = wizardTargetRadius * view.zoom
      targetCanvas.width = Math.ceil(2 * radius) + 8
      targetCanvas.height = Math.ceil(2 * radius * projection) + 8
      targetCanvas.style.transform = `translate(${target.x - x}px, ${row - y}px) scale(${1 / view.zoom}) translate(-50%, -50%)`
      paintWizardTarget(targetCanvas.getContext('2d')!, target, { x: target.x, y: row, zoom: view.zoom }, depth)
    }
    ring = { point, reach, target, view, depth, opening }
  }
  function projectBattle(site: Location, frame: View, district: Pick<View, 'cx' | 'cy'>) {
    if (!active) live.add(site.id)
    else if (active.id !== site.id) openingGround = false
    active = site
    removeArt(site.id)
    field.style.left = site.x - frame.cx + 'px'
    field.style.top = Math.round(site.y * projection) - frame.cy + 'px'
    field.style.width = frame.w + 'px'
    field.style.height = frame.h + 'px'
    extended = frame.cx !== district.cx || frame.cy !== district.cy || frame.w !== 2 * district.cx || frame.h !== 2 * district.cy
    projected = { site, frame }
    sampled = undefined
    field.classList.toggle('extended', extended)
    ground.style.maskSize = 2 * district.cx + 'px ' + 2 * district.cy + 'px'
    ground.style.maskPosition = frame.cx - district.cx + 'px ' + (frame.cy - district.cy) + 'px'
  }

  let defeat: { from: AtlasView, progress: number, width: number, height: number } | undefined
  function draw(next: AtlasView) {
    if (campaign.hidden) return
    const previousZoom = view.zoom
    view = next
    const { x, y, zoom } = view
    plane.style.transform = 'scale(' + zoom + ') translate(' + -x + 'px,' + -y + 'px)'
    const pinScale = Math.max(.28, Math.min(1, zoom * 15))
    plane.style.setProperty('--pin', String(pinScale / zoom))
    plane.style.setProperty('--pin-scale', String(pinScale))
    plane.style.setProperty('--pin-center', String(Math.max(0, Math.min(1, (labelZoom - zoom) / .04))))
    plane.classList.toggle('overview', zoom < .16)
    plane.classList.toggle('regional', zoom < labelZoom)
    const previous = detailed
    detailed = atDrawingScale(zoom)
    campaign.classList.toggle('drawing', detailed)
    wizard.position(view, detailed)
    field.hidden = !detailed
    summary.hidden = true
    const viewport = atlasWindow(view, frame())
    const { left, top, right, bottom } = viewport
    const pad = 100 / zoom
    visible = new Set()
    let selected: Location | undefined
    const sites: Location[] = []
    let nearest = Infinity
    for (const site of world?.plan.sites ?? [{ ...last, ...settlement(last.kind) }]) {
      if (world?.scarred(site)) continue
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
      } else {
        if (site.x < left - pad || site.x > right + pad || row < top - pad || row > bottom + pad) continue
        const { scale } = site.footprint
        if (zoom < (thresholds.get(site.id) ?? 0) && !owned.has(site.id) && !targets.has(site.id) && site.id !== last.id) continue
        let pin = buttons.get(site.id)
        if (!pin) {
          pin = spot(site, scale)
          buttons.set(site.id, pin)
          settlements.append(pin.button)
        }
        if (zoom >= labelZoom) pin.rate()
      }
      visible.add(site.id)
    }
    for (const [id, pin] of buttons) {
      if (!detailed && visible.has(id)) continue
      pin.button.remove()
      buttons.delete(id)
    }
    syncBuildings()
    inReach = !!selected
    if (selected) {
      const distance = (s: Location) => (x - s.x) ** 2 + (y / projection - s.y) ** 2
      sites.sort((a, b) => Number(b === selected) - Number(a === selected)
        || Number(visible.has(b.id)) - Number(visible.has(a.id)) || distance(a) - distance(b))
    }
    tiles.updateScreen(view, innerWidth, innerHeight, previousZoom)
    move(selected, detailed, sites)
    clearTimeout(refine)
    if (defeat?.progress === 1) return tiles.pause()
    if (previous !== detailed || !painting || performance.now() - requestedAt >= 120) {
      if (zoom === previousZoom) return paint(tiles.request)
      paint(tiles.preview)
    }
    refine = window.setTimeout(() => paint(tiles.request), 64)
  }

  function focus(site: Location) {
    return { x: site.x, y: site.y * projection, zoom: focusScale(innerWidth, innerHeight) }
  }
  let confined = false
  let zoomLimited = false
  let kingdomBounds: AtlasBounds | undefined
  const worldLimits = () => ({
    min: kingdomBounds ? Math.min(overview().zoom, homeView(kingdomBounds, innerWidth, innerHeight).zoom) : overview().zoom,
    max: Math.min(maxAtlasZoom, Math.max(10, innerWidth / 200)), bounds,
  })
  function limits(): CameraLimits {
    const world = worldLimits()
    if (!zoomLimited) return world
    const opening = openingLimits(last, getLevel(), innerWidth, innerHeight, world.max)
    return confined ? opening : { ...world, min: opening.min }
  }
  function homeDestination() {
    if (zoomLimited) return limits().start ?? focus(last)
    if (kingdomBounds) {
      const opening = owned.has(capital.id) && (owned.size === 1 || owned.size === 2 && owned.has(westernVillageId))
      if (opening && world) {
        const city = world.at(-2, 0), village = world.at(-1, 0)
        if (city && village && !world.scarred(city)) return homeView(kingdomBounds, innerWidth, innerHeight, { city, village })
      }
      return homeView(kingdomBounds, innerWidth, innerHeight)
    }
    const size = world?.bounds(capital) ?? (last.id === capital.id ? getLevel() : districtBounds(capital))
    return capitalView(capital, size, innerWidth, innerHeight)
  }
  const camera = bindAtlas(surface, draw, () => camera.fly(homeDestination()), stop, limits, onInput)
  let pendingHome = false
  let resumingWizard = false
  let guidingWizard = false
  function showWizardTarget() {
    if (!world || !guidingWizard) return
    const village = world.plan.sites.find(site => site.id === westernVillageId)!
    void world.wizardTarget(wizard.point, wizardOptions.start).then(target => {
      if (!guidingWizard || defeat) return
      wizard.guide(target)
      if (resumingWizard) return
      const view = wizardLessonView(wizard.point, target, village, innerWidth, innerHeight)
      if (document.querySelector('dialog[open]')) camera.jump(view)
      else camera.fly(view)
    }).catch(report)
  }
  function focusWizard(point: Point, progress: number) {
    if (!defeat) {
      camera.freeze()
      wizard.setMovable(false)
    } else if (defeat.progress === progress && defeat.width === innerWidth && defeat.height === innerHeight) return view
    defeat = { from: defeat?.from ?? view, progress, width: innerWidth, height: innerHeight }
    draw(defeatView(defeat.from, point, progress, innerWidth, innerHeight))
    return view
  }

  let outlined = 0
  function territory(site: Location) {
    last = site
    const count = owned.size
    if (count !== outlined) kingdomBounds = pendingTerritoryBounds(owned.values())
    if (world && count !== outlined) {
      outlined = count
      void world.border([...owned.keys()]).then(({ path, bounds }) => {
        if (count !== owned.size) return
        kingdomBounds = bounds
        perimeter.setAttribute('d', path)
        if (pendingHome && !camera.navigated && !defeat) camera.jump(homeDestination())
        pendingHome = false
      }).catch(report)
    }
    targets = new Set(world ? [...world.frontier(owned)].map(s => s.id) : [capital.id])
    settlements.replaceChildren()
    buttons.clear()
    home.title = home.ariaLabel = owned.size ? 'Show your kingdom' : 'Return to ' + capital.name
    if (!campaign.hidden) draw(view)
  }

  return {
    jump: (site: Location) => camera.jump(focus(site)),
    setPaused(paused: boolean) {
      strays.move(!paused)
      showPause(paused)
    },
    zoomToBattle: () => camera.fly(battleResumeView(view)),
    get spellView() { return view },
    focusSpell(reach: number) {
      camera.jump({ x: wizard.point.x, y: wizard.point.y * projection,
        zoom: Math.min(.2, innerWidth * .42 / reach, innerHeight * .7 / reach) })
    },
    bindDebug(actions: DebugActions) {
      return bindDebug({
        ...actions, worldSeed: capital.seed, sites: () => world?.plan.sites, report,
        async rateAll() {
          const { plan, rate } = world!
          for (let i = 0; i < plan.sites.length; i += 12) await Promise.all(plan.sites.slice(i, i + 12).map(rate))
        },
        center: () => ({ x: view.x, y: view.y / projection }),
      })
    },
    home, updateKingdom, strays, wizard, focusWizard, projectBattle, createBattlefield, inspectLayers,
    warmMarkers: (calm: Calm) => warmMarkers(world!.plan.sites, owned, color, calm),
    battleWindow: (site: Location) => battleWindow(districtView(site, view, innerWidth, innerHeight)),
    rememberBuildings: previews.present, restoreBuildings: previews.restore,
    showBattles(id: number, neighbors: readonly { id: number }[]) {
      if (!previewsChanged && live.size === 1 + neighbors.length && live.has(id) && neighbors.every(d => live.has(d.id))) return
      previewsChanged = false
      live.clear()
      live.add(id)
      for (const other of neighbors) live.add(other.id)
      syncBuildings()
    },
    setControls(next: CameraControls & { attack: boolean, moveWizard: boolean, step: Lesson | undefined }) {
      wizard.setMovable(next.moveWizard)
      const changed = attack !== next.attack || confined !== next.confined
      attack = next.attack
      if (attack) {
        clearTimeout(hideNotice)
        notice.hidden = true
      }
      confined = next.confined
      zoomLimited = next.zoomLimited
      camera.setControls(next)
      if (guidingWizard !== (next.step === 'wizard')) {
        resumingWizard = false
        guidingWizard = next.step === 'wizard'
        if (guidingWizard) showWizardTarget()
        else wizard.guide(undefined)
      }
      settlements.inert = confined || !next.pan || !next.zoom
      if (changed && !campaign.hidden) draw(view)
      if (!next.zoom && active && !detailed) camera.jump(focus(active))
    },
    get zoomProgress() { return zoomOutProgress(view.zoom, worldLimits()) },
    get visible() { return !field.hidden && !!active && (visible.has(active.id) || extended && inReach || strays.troops.length > 0) },
    get density() { return tiles.density },
    get atlasTerrain() { return atlasTerrain() },
    get approachColumns() {
      if (!projected || !atlasTerrain()) return
      if (sampled !== tiles.depth) {
        const { site, frame } = projected
        columns = tiles.approachDepth(site.x, Math.round(site.y * projection), frame)
        sampled = tiles.depth
      }
      return columns
    },
    relative: (site: Location) => districtView(site, view, innerWidth, innerHeight),
    refresh: () => draw(view),
    scar(impact: Scar) {
      openingGround = false
      if (world) thresholds = markerThresholds(world)
      tiles.scar(impact)
      draw(view)
    },
    connect(kingdom: Kingdom) {
      world = kingdom
      thresholds = markerThresholds(world)
      if (world.scars.length) openingGround = false
      showWizardTarget()
      tiles.connect(world.connectPainter, world.scars.length > 0)
      strays.connect(world)
      territory(last)
    },
    capture(site: Location) {
      previews.capture(site.id)
      territory(site)
    },
    captureRegion(sites: Location[]) {
      for (const site of sites) previews.capture(site.id)
      if (sites.length) territory(sites[sites.length - 1])
      updateKingdom()
    },
    show(site: Location, initial: View, district: View, wheels: WheelEvent[], storage: { runId: string, firstVisit: boolean } | undefined) {
      territory(site)
      surface.hidden = tools.hidden = false
      campaign.style.setProperty('--terrain-color', grassColor(site.biome))
      actors.style.visibility = ground.style.visibility = ''
      field.append(ground, actors)
      surface.append(document.querySelector('#game')!)
      projectBattle(site, district, district)
      if (storage) {
        const { runId } = storage
        const save = () => {
          if (!defeat && (!pendingHome || camera.navigated)) saveCamera(runId, layout, view)
        }
        window.addEventListener('pagehide', save)
        document.addEventListener('visibilitychange', () => { if (document.hidden) save() })
      }
      if (storage && !storage.firstVisit) {
        const saved = restoreCamera(storage.runId, layout, bounds)
        view = constrainView(saved ?? homeDestination(), limits(), innerWidth, innerHeight)
        pendingHome = !saved && !zoomLimited && !!kingdomBounds
        resumingWizard = guidingWizard
      } else view = battleView(site, initial, innerWidth)
      campaign.hidden = false
      camera.start(view)
      draw(view)
      for (const wheel of wheels) camera.wheel(wheel)
    },
  }
}
