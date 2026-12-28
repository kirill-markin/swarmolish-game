import { biomeFor } from './content/biomes.ts'
import type { PlayerColor } from './content/player-color.ts'
import { races } from './content/races.ts'
import { frontierSites, rowHeight, spacing, type Kingdom, type Location } from './generation/campaign.ts'
import { atlasOverlaps, atlasWindow, bindAtlas, fitAtlas, type AtlasBounds, type AtlasView } from './input/atlas.ts'
import { landscape } from './rendering/atlas.ts'
import { expeditionRoutes, kingdomOutline, marker, routes } from './rendering/campaign.ts'
import { bindSettlementPreview, nearestSettlement } from './settlement-preview.ts'
import { projection, type Point } from './world.ts'
import type { Calm } from './warm-up.ts'
import './campaign.css'

const campaign = document.querySelector<HTMLElement>('#campaign')!
campaign.innerHTML = `
  <div id="atlas" hidden tabindex="0" aria-label="Drag to pan. Scroll or pinch to zoom. Home fits your kingdom.">
    <div id="plane">
      <div id="lands" aria-hidden="true"></div>
      <svg id="roads" aria-hidden="true" fill="none"></svg>
      <div id="settlements"></div>
    </div>
  </div>
  <button id="replay" class="panel" hidden>Replay</button>
  <div id="scout" class="panel" hidden></div>
  <div class="map-tools" hidden>
    <button id="home" class="panel" title="Fit my kingdom (Home)" aria-label="Fit my kingdom">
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
const status = document.querySelector<HTMLElement>('#territory')!
const header = document.querySelector('header')!
const prompt = document.querySelector<HTMLElement>('#mission')!
const summary = campaign.querySelector<HTMLElement>('#scout')!
const tools = campaign.querySelector<HTMLElement>('.map-tools')!
const replay = campaign.querySelector<HTMLElement>('#replay')!
const home = campaign.querySelector<HTMLButtonElement>('#home')!

function mapPaths(id: string) {
  const layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  layer.id = id
  layer.setAttribute('aria-hidden', 'true')
  layer.setAttribute('fill', 'none')
  return layer
}

export type WorldMap = Readonly<{
  show: (last: Location) => void
  // Gets the land, roads and settlement icons ready that show(last) will need once this territory is owned.
  // Call it while the map is out of view. The land is done when it is painted or another view replaces it.
  prepare: (last: Location, territory: ReadonlyMap<number, Location>, calm: Calm) => Promise<void>
  // Takes effect after the tile in progress. Showing the map resumes painting.
  pausePainting: () => void
  resumePainting: () => void
}>

export function bindCampaign(world: Kingdom, owned: ReadonlyMap<number, Location>, color: PlayerColor, choose: (site: Location) => void,
  replayBattle: () => void, report: (error: Error) => void): WorldMap {
  const tiles = landscape(terrain, world.seed, world.layout)
  const outlineLayer = mapPaths('kingdom-outline')
  const expedition = mapPaths('expedition')
  roads.before(outlineLayer)
  roads.after(expedition)
  replay.onclick = replayBattle
  home.setAttribute('aria-keyshortcuts', 'Home')
  const buttons = new Map<number, HTMLButtonElement>()
  let bounds = ''
  let targets: ReadonlyMap<number, Location>
  let detailedSites: Location[] = []
  let approachingSite: Location | undefined
  let outline: ReturnType<typeof kingdomOutline>
  let territorySize = -1
  let viewport: AtlasBounds
  let visiblePainting: Promise<void> | undefined
  surface.style.setProperty('--player-color', color)
  status.style.color = color
  const canAttack = (site: Location) => targets.has(site.id)
  const siteState = (site: Location) => owned.has(site.id) ? 'In your kingdom'
    : canAttack(site) ? 'Attack' : 'Capture a neighbor by road'
  const preview = bindSettlementPreview(campaign, surface, settlements, world, siteState, canAttack, choose, report)

  function spot(site: Location) {
    const taken = owned.has(site.id)
    const open = canAttack(site)
    const button = document.createElement('button')
    button.className = 'location ' + (taken ? 'captured' : open ? 'reachable' : 'remote')
    button.style.left = site.x + 'px'
    button.style.top = site.y * projection + 'px'
    button.dataset.site = String(site.id)
    button.dataset.difficulty = String(site.difficulty)
    const state = siteState(site)
    const detail = site.name + ' · ' + site.kind + ' · Difficulty ' + site.difficulty + ' · ' + races[site.race].name + ' · ' + biomeFor(site.biome).name
    button.ariaLabel = detail + ' · ' + state
    if (!open) {
      button.ariaDisabled = 'true'
      button.tabIndex = -1
    }
    const label = document.createElement('span')
    label.innerHTML = `<strong>${site.difficulty}</strong><span>${site.name}</span>`
    button.append(marker(site, taken ? color : undefined), label)
    const inspect = () => {
      summary.textContent = detail + ' · ' + state
      summary.hidden = false
    }
    button.onpointerenter = e => {
      if (!e.buttons && e.pointerType === 'mouse') inspect()
    }
    button.onfocus = () => {
      if (!button.matches(':focus-visible')) return
      const rect = button.getBoundingClientRect()
      if (rect.left < 0 || rect.top < 80 || rect.right > innerWidth || rect.bottom > innerHeight - 80) {
        focus({ x: site.x, y: site.y * projection })
      }
      inspect()
    }
    button.onblur = button.onpointerleave = () => { summary.hidden = true }
    button.onclick = () => {
      if (open) {
        summary.hidden = true
        choose(site)
      } else inspect()
    }
    return button
  }

  function requestTiles({ x, y, zoom }: AtlasView) {
    return tiles.request({ x, y, zoom }, innerWidth, innerHeight)
  }

  function measureViewport() {
    const w = innerWidth / 2, h = innerHeight / 2
    const edge = Math.min(54, w * .16)
    viewport = {
      left: -w + edge, right: w - edge,
      top: Math.min(h * -.15, Math.max(header.getBoundingClientRect().bottom, prompt.getBoundingClientRect().bottom) + 22 - h),
      bottom: Math.max(h * .15, tools.getBoundingClientRect().top - 22 - h),
    }
  }

  // Quantize the padded viewport so small pans can reuse the same elements.
  function visibleArea({ x, y, zoom }: AtlasView) {
    const block = 128
    const halfWidth = innerWidth / (2 * zoom) + 60, halfHeight = innerHeight / (2 * zoom) + 54
    return {
      west: Math.floor((x - halfWidth) / block) * block,
      east: Math.ceil((x + halfWidth) / block) * block,
      north: Math.floor((y - halfHeight) / block) * block / projection,
      south: Math.ceil((y + halfHeight) / block) * block / projection,
    }
  }

  function detailZoom() {
    return Math.max(.8, innerWidth / (16 * spacing), innerHeight / (12 * rowHeight * projection))
  }

  function overviewSites({ west, east, north, south }: ReturnType<typeof visibleArea>) {
    const sites: Location[] = []
    for (const list of [owned.values(), targets.values()]) {
      for (const site of list) {
        if (site.x >= west && site.x <= east && site.y >= north && site.y <= south) sites.push(site)
      }
    }
    return sites
  }

  function draw(view: AtlasView, aim: Point, approaching: boolean) {
    if (surface.hidden || campaign.hidden) return
    const { x, y, zoom } = view
    plane.style.transform = `scale(${zoom}) translate(${-x}px, ${-y}px)`
    plane.style.setProperty('--map-unit', String(1 / zoom))
    plane.style.setProperty('--pin', String(Math.max(.68 / zoom, Math.min(1, 2.4 / zoom))))
    plane.classList.toggle('overview', zoom < 1.65)
    const painting = requestTiles(view)
    if (painting !== visiblePainting) {
      visiblePainting = painting
      painting.catch(report)
    }
    const screen = atlasWindow(view, {
      left: -innerWidth / 2, top: -innerHeight / 2, right: innerWidth / 2, bottom: innerHeight / 2,
    })
    const { bounds: realm, patches } = outline
    const footprint = Math.max(realm.right - realm.left, realm.bottom - realm.top) * zoom
    const inView = atlasOverlaps(screen, realm) && (!patches.length || patches.some(patch => atlasOverlaps(screen, patch)))
    home.classList.toggle('kingdom-away', !inView || footprint < 48)
    plane.classList.toggle('kingdom-small', footprint < 22)
    if (approaching) {
      preview.draw(view, aim, detailedSites, approachingSite)
      return
    }
    const range = visibleArea(view)
    const { west, east, north, south } = range
    const minimum = detailZoom()
    const detail = zoom >= minimum
    const regional = !detail && zoom >= .24
    const distant = !detail && !regional
    plane.style.setProperty('--remote-opacity', String(Math.max(0, Math.min(1, (zoom / minimum - 1) * 5))))
    plane.classList.toggle('regional', regional)
    plane.classList.toggle('distant', distant)
    const key = detail || regional ? [detail, west, east, north, south].join(',') : 'distant'
    if (key !== bounds) {
      bounds = key
      drawSites(range, detail, regional)
    }
    preview.draw(view, aim, detailedSites, undefined)
  }

  function drawSites(range: ReturnType<typeof visibleArea>, detail: boolean, regional: boolean) {
    const { west, east, north, south } = range
    const sites = detail ? world.sitesIn(west, north, east, south) : regional ? overviewSites(range) : []
    detailedSites = detail ? sites : []
    const visible = new Set<number>()
    for (const site of sites) {
      visible.add(site.id)
      if (!buttons.has(site.id)) {
        const button = spot(site)
        buttons.set(site.id, button)
        settlements.append(button)
      }
    }
    for (const [id, button] of buttons) {
      if (!visible.has(id)) {
        if (button === document.activeElement) surface.focus({ preventScroll: true })
        button.remove()
        buttons.delete(id)
      }
    }
    roads.innerHTML = detail ? routes(world, world.roadsIn(west, north, east, south), owned, targets, color) : ''
  }

  surface.addEventListener('pointerdown', () => { summary.hidden = true })
  window.addEventListener('resize', () => {
    if (!campaign.hidden && !surface.hidden) measureViewport()
  })
  const { focus, frameOn, jump } = bindAtlas(surface, draw, () => {
    measureViewport()
    return fitAtlas(outline.bounds, viewport, 2.15)
  }, point => {
    approachingSite = nearestSettlement(world, point)
    return { x: approachingSite.x, y: approachingSite.y * projection }
  })

  function nextTarget(territory: ReadonlyMap<number, Location>) {
    return world.trail.find(site => !territory.has(site.id))
  }

  function center(last: Location, next: Location | undefined): Point {
    return next ? { x: (last.x + next.x) / 2, y: (last.y + next.y) * projection / 2 }
      : { x: last.x, y: last.y * projection }
  }

  // Fills the caches behind draw(), one settlement at a time because a new road district takes a few milliseconds.
  async function prepareSettlements(view: AtlasView, territory: ReadonlyMap<number, Location>, calm: Calm) {
    if (view.zoom < detailZoom()) return
    const { west, east, north, south } = visibleArea(view)
    for (const site of world.sitesIn(west, north, east, south)) {
      await calm()
      world.roads(site)
      marker(site, territory.has(site.id) ? color : undefined)
    }
    await calm()
    world.roadsIn(west, north, east, south)
  }

  async function prepare(last: Location, territory: ReadonlyMap<number, Location>, calm: Calm) {
    const view = frameOn(center(last, nextTarget(territory)))
    await Promise.all([requestTiles(view), prepareSettlements(view, territory, calm)])
  }

  function show(last: Location) {
    const next = nextTarget(owned)
    if (territorySize !== owned.size) {
      territorySize = owned.size
      targets = frontierSites(world, owned)
      outline = kingdomOutline(world, owned, color)
      outlineLayer.innerHTML = outline.markup
      expedition.innerHTML = expeditionRoutes(world, owned, targets)
    }
    status.textContent = owned.size + (owned.size === 1 ? ' settlement' : ' settlements')
    prompt.textContent = next ? 'Capture ' + next.name + ' · Difficulty ' + next.difficulty
      : 'Follow a gold road to expand'
    summary.hidden = true
    preview.clear()
    bounds = ''
    buttons.clear()
    settlements.replaceChildren()
    surface.hidden = tools.hidden = false
    replay.hidden = !owned.size
    measureViewport()
    jump(frameOn(center(last, next)))
    tiles.resume()
    surface.focus({ preventScroll: true })
  }

  return { show, prepare, pausePainting: tiles.pause, resumePainting: tiles.resume }
}
