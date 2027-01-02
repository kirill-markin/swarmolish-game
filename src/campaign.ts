import { zoomOut } from './locale/en/map-lessons.ts'
import { mapHint } from './map-objectives.ts'
import {
  atlasControls, battleInProgress, capturePreview, homeLabel, mapLevel, mapReward, needFireball, settlementLabel, showWizard, wizardUnderAttack, zoomInLabel, zoomOutLabel,
} from './locale/en/map.ts'
import { victoryPoints } from './progression.ts'
import type { Scar } from './generation/scars.ts'
import type { Town } from './kingdom.ts'
import { restoreCamera, saveCamera } from './input/camera-save.ts'
import { bindWizard, type WizardControls } from './input/wizard.ts'
import { bindTooltips } from './input/tooltips.ts'
import { bindPause } from './input/pause.ts'
import { paintWizardRange, paintWizardTarget } from './rendering/wizard-range.ts'
import type { KingdomStats } from './kingdom-stats.ts'
import type { SimulationFrame } from './simulation/worker.ts'
import type { GameCommand } from './simulation/worker-save.ts'
import type { Area, DistrictRating, Kingdom, Location } from './generation/campaign.ts'
import type { WorldLayout } from './generation/campaign-base.ts'
import type { SettlementFootprint } from './generation/settlement-rank.ts'
import { settlement } from './generation/settlement-size.ts'
import { townCapacity } from './generation/town.ts'
import { worldGrid } from './generation/world-grid.ts'
import { atDrawingScale, atlasWindow, battleView, battleWindow, districtView, bindAtlas, constrainView, defeatView, fitAtlas, focusScale, homeView, inBattleReach, maxAtlasZoom, openingLimits, spellRangeView, wizardLessonView, zoomOutProgress, type AtlasBounds, type AtlasView, type CameraAction, type CameraControls, type CameraLimits } from './input/atlas.ts'
import { battleDensity } from './rendering/atlas-tiles.ts'
import { groundCenter } from './rendering/landscape-layout.ts'
import { landscape, type DistrictArt } from './rendering/atlas.ts'
import { battleBadge, overviewMagic } from './rendering/map-activity.ts'
import { labelZoom, markerLayout, ownedMarker } from './rendering/atlas-markers.ts'
import { marker, settlementSheet, warmMarkers } from './rendering/atlas-settlements.ts'
import { settlementArt, settlementPreviews } from './rendering/settlement-art.ts'
import { grassColor } from './rendering/sketch.ts'
import { projection, type GameSnapshot, type Level, type Point, type View } from './world.ts'
import { wizardTargetRadius } from './wizard.ts'
import { nearEnemy, westernVillageId, type Lesson } from './onboarding.ts'
import { createStrays } from './rendering/strays.ts'
import { inspectLayers, type Scene } from './input/inspect-field.ts'
import { inspectLevelGround } from './input/inspect-ground.ts'
import { inspectMagic } from './input/inspect-magic.ts'
import type { HandbookSubject } from './handbook.ts'
import { bindLessonArrow } from './input/lesson-arrow.ts'
import { createBattlefield } from './world-battles.ts'
import { bindDebug, type DebugActions } from './debug.ts'
import { createDebugRanges } from './debug-ranges.ts'
import './campaign.css'
import './input/spell-aim.css'
import './input/kingdom-aim.css'

const campaign = document.querySelector<HTMLElement>('#campaign')!
campaign.innerHTML = `
  <div id="atlas" hidden aria-label="${atlasControls}">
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
    <svg id="quest-marker" viewBox="-2 -2 24 31" aria-hidden="true">
      <path id="quest-star" d="M10 1l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9L5.5 12 1 7.6l6.2-.9z"/>
      <path d="M5 21h10l-5 5z"/>
    </svg>
  </div>
  <div id="upgrade-notice" class="panel" role="status" hidden>
    ${needFireball}
  </div>
  <div id="scout" class="panel" hidden></div>
  <div class="map-tools" hidden>
    <button id="home" class="panel" aria-label="${homeLabel}">
      <svg class="home-icon" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M9 0h2v3h6v6h3v2h-3v6h-6v3H9v-3H3v-6H0V9h3V3h6zM5 5v10h10V5zM8 8h4v4H8z"/></svg>
    </button>
    <button id="farther" class="panel" aria-label="${zoomOutLabel}">−</button>
    <button id="closer" class="panel" aria-label="${zoomInLabel}">+</button>
  </div>
`
const surface = campaign.querySelector<HTMLElement>('#atlas')!
const plane = campaign.querySelector<HTMLElement>('#plane')!
const terrain = campaign.querySelector('#lands')!
const perimeter = campaign.querySelector('#perimeter')!
const settlements = campaign.querySelector<HTMLElement>('#settlements')!
const questMarker = campaign.querySelector<SVGSVGElement>('#quest-marker')!
const summary = campaign.querySelector<HTMLElement>('#scout')!
const tools = campaign.querySelector<HTMLElement>('.map-tools')!
const home = campaign.querySelector<HTMLButtonElement>('#home')!

const field = campaign.querySelector<HTMLElement>('#battle-layer')!
const ground = document.querySelector<HTMLCanvasElement>('#ground')!
const actors = document.querySelector<HTMLCanvasElement>('#actors')!

export { switchDebugFaction } from './debug-faction.ts'
export { bindJournal } from './journal-controls.ts'
export { battleAutosave } from './battle-autosave.ts'

export type WorldMap = ReturnType<typeof bindCampaign>

export function bindCampaign(capital: Location, layout: WorldLayout, owned: ReadonlyMap<number, Location>, getLevel: () => Level,
  move: (near: Location | undefined, playing: boolean, sites: Location[]) => void,
  stop: () => void, report: (error: Error) => void, onInput: (action: CameraAction) => void, send: (cmd: GameCommand) => void,
  stats: KingdomStats, togglePause: () => void, wizardOptions: WizardControls, openTown: (id: number) => void, refreshPresence: () => void,
  getTowns: () => readonly Town[]) {
  const range = campaign.querySelector<HTMLCanvasElement>('#wizard-range')!
  const brush = range.getContext('2d')!
  const targetCanvas = campaign.querySelector<HTMLCanvasElement>('#wizard-target')!
  const wizard = bindWizard(surface, wizardOptions, stop, report, drawRange)
  let ranges: ReturnType<typeof createDebugRanges> | undefined
  const showPause = bindPause(tools, togglePause)
  bindTooltips()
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
  }, send, contentId => stats.summon(contentId), grid)
  strays.setWizard(wizard.point)
  const demo = document.querySelector('#demo')!
  demo.append(home.querySelector('svg')!.cloneNode(true))
  demo.insertAdjacentHTML('beforeend', `
    <svg id="flag" aria-hidden="true" viewBox="0 0 16 20">
      <path fill="#d99c57" d="M2 1h2v16h3v2H0v-2h2z"/>
      <path fill="currentColor" d="M4 2h10v2h-2v2h-2v2h2v2h2v1H4z"/>
    </svg>
    <div id="zoom-controls" aria-hidden="true">
      <span id="zoom-key"></span>
      <svg viewBox="0 0 24 16" fill="#ffcd55">
        <path fill="currentColor" d="M3 0h6v1h2v2h1v10h-1v2H9v1H3v-1H1v-2H0V3h1V1h2z"/>
        <path fill="#211b2b" d="M4 0h4v7h4v1H0V7h4z"/>
        <path d="M5 1h2v5H5z"/>
        <path id="wheel-arrow" d="M18 2h2v7h4l-5 5-5-5h4z"/>
      </svg>
    </div>
    <div id="move-keys" aria-hidden="true"><span>W</span><span>A</span><span>S</span><span>D</span></div>
    <div id="fingers"></div>
    <span id="button-demo" aria-hidden="true"></span>
    <progress id="zoom-progress" aria-label="${zoomOut}" value="0"></progress>`)
  const zoomProgress = demo.querySelector<HTMLProgressElement>('#zoom-progress')!
  bindLessonArrow()
  home.setAttribute('aria-keyshortcuts', 'Home')
  const frame = () => ({ left: -innerWidth / 2, right: innerWidth / 2, top: -innerHeight / 2, bottom: innerHeight / 2 })
  const bounds = {
    left: grid.left, right: grid.right,
    top: grid.top * projection, bottom: grid.bottom * projection,
  }
  const overview = () => fitAtlas(bounds, frame(), .03)
  const buttons = new Map<number, ReturnType<typeof spot>>()
  const showMagic = overviewMagic(plane, report)
  const wizardPin = surface.querySelector<HTMLButtonElement>('#wizard')!
  let effects: GameSnapshot['worldMagic']
  let spellClock = 0
  let wars = new Set<number>()
  let warnAfter = 0
  let roamingGuardians: SimulationFrame['roamingGuardians']
  let guardianDistricts: number[] = []
  const struck = new Set<number>()
  let markers = markerLayout([])
  let markerRatingsStarted = false
  const buildings = new Map<number, ReturnType<typeof settlementArt>>()
  let previewsChanged = false
  const ruins = [...owned.values()].filter(site => !site.town).map(site => site.id)
  const previews = settlementPreviews(ruins, id => {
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
  let questTarget: number | undefined
  let refine: number | undefined
  let requestedAt = -Infinity
  let painting: Promise<void> | undefined
  let last: Location = capital
  settlements.style.setProperty('--settlement-sheet', settlementSheet)
  function layoutMarkers(kingdom: Kingdom) {
    markers = markerLayout(kingdom.plan.sites.filter(site => !kingdom.scarred(site))
      .map(site => owned.has(site.id) ? ownedMarker(site) : site))
    for (const [id, width] of markers.widths) {
      buttons.get(id)?.button.style.setProperty('--icon-min', width + 'px')
    }
  }

  let scouted: Location | undefined
  function refreshMarkers() {
    scouted = undefined
    settlements.replaceChildren()
    buttons.clear()
    if (world) layoutMarkers(world)
  }

  async function rateMarkers() {
    if (!world || markerRatingsStarted || !markers.widths.size) return
    markerRatingsStarted = true
    // Leave room for movement and battle requests between districts in the planner.
    for (const site of world.plan.sites) {
      if (!owned.has(site.id) && markers.widths.has(site.id)) await world.rate(site)
    }
    layoutMarkers(world)
    if (view.zoom < labelZoom) draw(view)
  }

  function spot(site: Location & { footprint: SettlementFootprint }) {
    const taken = owned.has(site.id)
    const pin = taken ? ownedMarker(site) : site
    const source = world?.byId(site.id)
    const capacity = source && townCapacity(source, strays.abilities)
    const button = document.createElement('button')
    button.className = taken ? 'location captured' : 'location'
    button.style.left = site.x + 'px'
    button.style.top = site.y * projection + 'px'
    button.dataset.site = String(site.id)
    button.dataset.scale = pin.footprint.scale
    const width = markers.widths.get(site.id)
    if (width) button.style.setProperty('--icon-min', width + 'px')
    if (site.id === questTarget) button.setAttribute('aria-describedby', 'tracked-quest')
    const kind = !site.town && (site.id === capital.id || taken) ? 'Clearing' : pin.kind
    const label = document.createElement('span')
    label.innerHTML = `<strong>…</strong><span>${site.name}</span>`
    button.append(marker({ kind, race: pin.race }), label)
    if (wars.has(site.id)) {
      button.classList.add('fighting')
      button.ariaDescription = battleInProgress
      button.insertAdjacentHTML('beforeend', battleBadge)
    }
    button.ariaLabel = settlementLabel(site, kind, taken, capacity)
    function showRating({ difficulty: value, materials }: DistrictRating) {
      const points = victoryPoints(site, owned, getTowns())
      button.dataset.difficulty = String(value)
      button.ariaLabel = settlementLabel(site, kind, taken, capacity, value, points, materials)
      label.firstElementChild!.textContent = mapLevel(value, taken ? capacity : undefined)
      for (const material of materials) {
        const icon = document.createElement('i')
        icon.className = 'material ' + material
        icon.setAttribute('aria-hidden', 'true')
        label.insertBefore(icon, label.lastElementChild)
      }
      if (points) {
        const reward = document.createElement('b')
        reward.textContent = mapReward(points)
        label.append(reward)
      }
    }
    let requested = false
    function rate() {
      if (requested || !world) return
      requested = true
      if (kind === 'Clearing') showRating({ difficulty: pin.difficulty, materials: [] })
      else void world.overview(site).then(showRating).catch(report)
    }
    function inspect() {
      rate()
      button.classList.add('hovered')
    }
    function leave() {
      button.classList.remove('hovered')
    }
    button.onfocus = inspect
    button.onblur = leave
    button.onpointerenter = e => { if (!e.buttons && e.pointerType === 'mouse') inspect() }
    button.onpointerleave = e => { if (e.pointerType === 'mouse') leave() }
    button.onclick = () => {
      leave()
      if (taken) openTown(site.id)
      else camera.fly(focus(site))
    }
    return { button, rate }
  }

  function scout(site: Location | undefined) {
    if (site && site === scouted) return
    scouted = site
    summary.hidden = true
    if (!world || !site) return
    void world.rate(site).then(() => {
      if (scouted !== site || owned.has(site.id)) return
      summary.textContent = capturePreview(site.name, victoryPoints(site, owned, getTowns()))
      summary.hidden = false
    }).catch(report)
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
    if (!detailed || !visible.has(id) || struck.has(id)) return
    let art = buildings.get(id)
    if (art?.layout !== layout) {
      art?.remove()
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
  let inspection = 0
  async function inspect(event: MouseEvent, scene: Scene, frame: View, open: (subject: HandbookSubject, district?: number) => void) {
    const request = ++inspection
    const { clientX: x, clientY: y } = event
    const target = event.target as Element
    const pin = target.closest<HTMLElement>('.location')
    if (pin) {
      const id = Number(pin.dataset.site)
      const site = world?.byId(id) ?? (last.id === id ? last : undefined)
      if (site) open({ kind: 'settlement', site, owned: owned.has(id) })
      return
    }
    // The disabled wizard handle lets clicks pass through during the first lessons.
    const box = wizardPin.getBoundingClientRect()
    if (target.closest('#wizard, #destination') || (!wizardPin.hidden && x >= box.left && x < box.right && y >= box.top && y < box.bottom)) {
      return open({ kind: 'wizard' })
    }
    if (detailed || campaign.hidden) {
      const { left, top, width, height } = actors.getBoundingClientRect()
      if (width && height) {
        const u = (x - left) * frame.w / width, v = (y - top) * frame.h / height
        const hit = inspectLayers(u, v, scene)
        if (hit) return open(hit.subject, hit.id)
        if (campaign.hidden) {
          const ground = inspectLevelGround(getLevel(), { x: u - frame.cx, y: (v - frame.cy) / projection })
          if (ground !== undefined) open({ kind: 'ground', ground })
          return
        }
      }
      // Districts outside the live simulation have a painted settlement preview.
      for (const [id, art] of buildings) {
        if (!art.contains(x, y)) continue
        const site = world?.byId(id)
        if (site) return open({ kind: 'settlement', site, owned: owned.has(id) })
      }
    }
    const point = {
      x: view.x + (x - innerWidth / 2) / view.zoom,
      y: (view.y + (y - innerHeight / 2) / view.zoom) / projection,
    }
    const spell = inspectMagic(point, effects, spellClock, view, innerWidth, innerHeight, matchMedia('(prefers-reduced-motion: reduce)').matches)
    if (spell) return open({ kind: 'spell', spell })
    const center = active ?? last
    const ground = world && atlasTerrain() ? await world.inspectGround(tiles.inspectionPoint(point))
      : inspectLevelGround(getLevel(), { x: point.x - center.x, y: point.y - center.y })
    if (request !== inspection || ground === undefined) return
    if (typeof ground === 'object') {
      if ('ground' in ground) return open({ kind: 'ground', ...ground })
      const { species, variant } = ground
      return open({ kind: 'scenery', prop: species, variant, race: species === 'sculpture' ? 'demons' : 'humans' })
    }
    open({ kind: 'ground', ground })
  }
  let ring: { point: Point, reach: number, target: Point | undefined, view: AtlasView, depth?: typeof tiles.depth, opening?: typeof projected, presence?: typeof strays.presence } | undefined
  function drawRange(point: Point, target: Point | undefined) {
    const opening = detailed && !atlasTerrain() ? projected : undefined
    const depth = detailed && !opening ? tiles.depth : undefined
    const reach = strays.range
    const presence = detailed ? strays.presence : undefined
    if (ring?.point === point && ring.reach === reach && ring.presence === presence && ring.target === target && ring.view === view && ring.depth === depth && ring.opening === opening
      && range.width === innerWidth && range.height === innerHeight) return
    if (range.width !== innerWidth) range.width = innerWidth
    if (range.height !== innerHeight) range.height = innerHeight
    // Before the atlas is ready, the opening field has its own ground below WebGL trees.
    if (opening && range.parentElement !== field) ground.after(range, targetCanvas)
    if (!opening && range.parentElement !== plane) terrain.after(range, targetCanvas)
    const x = opening ? opening.site.x - opening.frame.cx : 0
    const y = opening ? Math.round(opening.site.y * projection) - opening.frame.cy : 0
    range.style.transform = `translate(${view.x - x}px, ${view.y - y}px) scale(${1 / view.zoom}) translate(-50%, -50%)`
    if (ring?.presence !== presence) perimeter.parentElement!.classList.toggle('borderlands', !!presence?.field.edges)
    paintWizardRange(brush, point, view, depth, reach, presence?.field)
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
    ring = { point, reach, target, view, depth, opening, presence }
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

  // A guardian can enter a stationary viewport while its home city stays far away.
  function updateGuardianDistricts(viewport: AtlasBounds) {
    const next = roamingGuardians?.filter(guard => inBattleReach(guard, viewport)).map(guard => guard.id) ?? []
    if (next.length === guardianDistricts.length && next.every(id => guardianDistricts.includes(id))) return false
    guardianDistricts = next
    return true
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
    if (zoom < labelZoom && !markerRatingsStarted) void rateMarkers().catch(report)
    const previous = detailed
    detailed = atDrawingScale(zoom)
    strays.setDetailed(detailed)
    if (effects || previous !== detailed) showMagic(detailed ? undefined : effects, spellClock, view)
    campaign.classList.toggle('drawing', detailed)
    wizard.position(view, detailed)
    field.hidden = !detailed
    const viewport = atlasWindow(view, frame())
    if (detailed && (roamingGuardians || guardianDistricts.length)) updateGuardianDistricts(viewport)
    const { left, top, right, bottom } = viewport
    const pad = 100 / zoom
    visible = new Set()
    let questSite: Location | undefined
    let selected: Location | undefined
    let centered: Location | undefined
    const sites: Location[] = []
    let nearest = Infinity
    for (const site of world?.plan.sites ?? [{ ...last, ...settlement(last.kind) }]) {
      if (world?.scarred(site)) continue
      const row = site.y * projection
      if (detailed) {
        const crop = world ? world.bounds(site) : getLevel()
        const d = (x - site.x) ** 2 + ((y - row) / projection) ** 2
        const inRange = inBattleReach(site, viewport, crop) || guardianDistricts.includes(site.id)
        if (inRange) sites.push(site)
        if (d < nearest && inRange) {
          nearest = d
          selected = site
          centered = Math.abs(x - site.x) <= crop.width / 2 && Math.abs(y - row) <= crop.height * projection / 2 ? site : undefined
        }
        const { cx, cy } = groundCenter(crop)
        if (site.x < left - cx || site.x > right + cx || Math.round(row) < top - cy || Math.round(row) > bottom + cy) continue
      } else {
        if (site.x < left - pad || site.x > right + pad || row < top - pad || row > bottom + pad) continue
        if (struck.has(site.id)) continue
        if (zoom < (markers.thresholds.get(site.id) ?? 0) && !owned.has(site.id)
          && !wars.has(site.id) && site.id !== last.id && site.id !== questTarget) continue
        let pin = buttons.get(site.id)
        if (!pin) {
          pin = spot(site)
          buttons.set(site.id, pin)
          settlements.append(pin.button)
        }
        if (zoom >= labelZoom) pin.rate()
      }
      visible.add(site.id)
      if (site.id === questTarget && !struck.has(site.id)) questSite = site
    }
    if (questSite) {
      const lift = detailed ? Math.max(38, 100 * zoom) : 38 * pinScale
      const dx = (questSite.x - x) * zoom
      const dy = (questSite.y * projection - y) * zoom - lift
      questMarker.style.transform = `translate(${dx}px, ${dy}px)`
    }
    questMarker.style.visibility = questSite ? 'visible' : 'hidden'
    for (const [id, pin] of buttons) {
      if (!detailed && visible.has(id)) continue
      pin.button.remove()
      buttons.delete(id)
    }
    scout(centered && !owned.has(centered.id) && !struck.has(centered.id) && !confined ? centered : undefined)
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
  const worldLimits = () => ({
    min: overview().zoom,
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
    return homeView(wizard.point)
  }
  const camera = bindAtlas(surface, draw, () => camera.fly(homeDestination()), stop, limits, onInput)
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
    if (world && count !== outlined) {
      outlined = count
      void world.border([...owned.keys()]).then(({ path }) => {
        if (count !== owned.size) return
        perimeter.setAttribute('d', path)
        if (strays.abilities?.has('royalRoads')) refreshPresence()
      }).catch(report)
    }
    refreshMarkers()
    if (!campaign.hidden) draw(view)
  }

  return {
    jump: (site: Location) => camera.jump(focus(site)),
    focusQuestTarget() {
      if (!world || questTarget === undefined || settlements.inert || defeat) return false
      const site = world.plan.sites.find(site => site.id === questTarget)
      if (!site || world.scarred(site)) return false
      camera.fly(focus(site))
      return true
    },
    setQuestTarget(siteId: number | undefined) {
      if (siteId === questTarget) return
      if (questTarget !== undefined) buttons.get(questTarget)?.button.removeAttribute('aria-describedby')
      questTarget = siteId
      if (siteId !== undefined) buttons.get(siteId)?.button.setAttribute('aria-describedby', 'tracked-quest')
      draw(view)
    },
    activity(data: SimulationFrame, previousHp: number) {
      roamingGuardians = data.roamingGuardians
      if (detailed && (roamingGuardians || guardianDistricts.length) && updateGuardianDistricts(atlasWindow(view, frame()))) draw(view)
      if (data.wizardHp && data.wizardHp < previousHp && (!detailed || wizardPin.hidden) && performance.now() >= warnAfter) {
        wizardOptions.notice(wizardUnderAttack)
        warnAfter = performance.now() + 6000
      }
      if (effects || data.worldMagic) {
        effects = data.worldMagic
        spellClock = data.summonTick ?? data.tick
        if (!detailed) showMagic(effects, spellClock, view)
      }
      if (!data.wars) return
      const next = new Set(data.wars)
      const changed = [...wars].filter(id => !next.has(id)).concat(data.wars.filter(id => !wars.has(id)))
      wars = next
      if (detailed || !changed.length) return
      for (const id of changed) {
        buttons.get(id)?.button.remove()
        buttons.delete(id)
      }
      draw(view)
    },
    setPaused(paused: boolean) {
      plane.classList.toggle('map-paused', paused)
      tiles.setMotionPaused(paused)
      strays.move(!paused)
      showPause(paused)
    },
    get spellView() { return view },
    impactTerrain: () => world,
    focusSpell(reach: number) {
      const target = spellRangeView(view.zoom, wizard.point, reach, innerWidth, innerHeight)
      if (target) camera.jump(target)
    },
    mapHint,
    get ranges() { return ranges },
    bindDebug(actions: DebugActions) {
      return bindDebug({
        ...actions, worldSeed: capital.seed, sites: () => world?.plan.sites, report,
        showRanges(enabled) {
          ranges?.remove()
          ranges = enabled ? createDebugRanges(plane) : undefined
        },
        async rateAll() {
          const { plan, rate } = world!
          for (let i = 0; i < plan.sites.length; i += 12) await Promise.all(plan.sites.slice(i, i + 12).map(rate))
        },
        center: () => ({ x: view.x, y: view.y / projection }),
      })
    },
    home, strays, wizard, focusWizard, projectBattle, createBattlefield, inspect,
    async warmMarkers() {
      await warmMarkers()
      await rateMarkers()
    },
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
      home.dataset.tooltip = home.ariaLabel = zoomLimited ? homeLabel : showWizard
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
    showZoomProgress() { zoomProgress.value = zoomOutProgress(view.zoom, worldLimits()) },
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
    refreshMarkers,
    refresh: () => draw(view),
    hideImpact(id: number) {
      struck.add(id)
      removeArt(id)
      buttons.get(id)?.button.remove()
      buttons.delete(id)
      if (questTarget === id) questMarker.style.visibility = 'hidden'
    },
    landMeteors: tiles.landMeteors,
    finishImpacts() {
      tiles.cancelLandings()
      if (!struck.size) return
      struck.clear()
      draw(view)
    },
    scars(impacts: readonly Scar[], areas: readonly Area[]) {
      openingGround = false
      if (world) layoutMarkers(world)
      tiles.scars(impacts, areas)
      struck.clear()
      draw(view)
    },
    rebuild(town: Town) {
      if (!world) throw new Error('Cannot rebuild a settlement before loading the world.')
      openingGround = false
      if (town.level === 0) previews.capture(town.id)
      else previews.rebuild(town.id)
      removeArt(town.id)
      tiles.rebuild(town, world.townArea(town.id))
      refreshMarkers()
      draw(view)
    },
    connect(kingdom: Kingdom) {
      world = kingdom
      if (world.scars.length || world.capital.town) openingGround = false
      showWizardTarget()
      tiles.connect(world.connectPainter, !openingGround)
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
          if (!defeat) saveCamera(runId, layout, view)
        }
        window.addEventListener('pagehide', save)
        document.addEventListener('visibilitychange', () => { if (document.hidden) save() })
      }
      if (storage && !storage.firstVisit) {
        const saved = restoreCamera(storage.runId, layout, bounds)
        view = constrainView(saved ?? homeDestination(), limits(), innerWidth, innerHeight)
        resumingWizard = guidingWizard
      } else view = battleView(site, initial, innerWidth)
      campaign.hidden = false
      camera.jump(view)
      draw(view)
      for (const wheel of wheels) camera.wheel(wheel)
    },
  }
}

export { kingdomMagic } from './kingdom-magic.ts'
export { createQuestLog } from './quest-log.ts'
